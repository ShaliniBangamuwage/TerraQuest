import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto, RegisterDto } from './auth.dto';
import type { AccessTokenClaims, AuthenticatedUser } from './auth.types';
import { GoogleIdentityVerifier } from './google-identity-verifier';

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
  sessionId: string;
  refreshExpiresAt: Date;
};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly googleIdentityVerifier: GoogleIdentityVerifier,
  ) {}

  async register(dto: RegisterDto): Promise<{ id: string; email: string; fullName: string }> {
    if (dto.password !== dto.confirmPassword) {
      throw new UnprocessableEntityException('Passwords do not match');
    }
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    try {
      const user = await this.prisma.user.create({
        data: {
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          passwordHash,
          preferences: { create: { preferences: {} } },
        },
        select: { id: true, email: true, fullName: true },
      });
      return user;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, userAgent?: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    return this.issueSession(
      user.id,
      { id: user.id, email: user.email, fullName: user.fullName, avatarUrl: user.avatarUrl },
      userAgent,
    );
  }

  isGoogleClientConfigured(clientId?: string): boolean {
    return !!clientId && this.googleClientIds().includes(clientId);
  }

  async loginWithGoogle(idToken: string, userAgent?: string): Promise<TokenPair> {
    const clientIds = this.googleClientIds();
    if (clientIds.length === 0) {
      throw new ServiceUnavailableException('Google sign-in is not configured on this server');
    }

    let payload: Awaited<ReturnType<GoogleIdentityVerifier['verify']>>;
    try {
      payload = await this.googleIdentityVerifier.verify(idToken, clientIds);
    } catch {
      throw new UnauthorizedException('Google identity token is invalid or expired');
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Google did not provide a verified email address');
    }

    const email = payload.email.trim().toLowerCase();
    const existingIdentity = await this.prisma.googleIdentity.findUnique({
      where: { googleSub: payload.sub },
      include: { user: true },
    });
    if (existingIdentity) {
      const user = existingIdentity.user;
      return this.issueSession(
        user.id,
        { id: user.id, email: user.email, fullName: user.fullName, avatarUrl: user.avatarUrl },
        userAgent,
      );
    }

    const existingAccount = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingAccount) {
      throw new ConflictException(
        'An account with this email already exists. Sign in to that account before linking Google.',
      );
    }

    const name = payload.name?.trim().slice(0, 120) || email.split('@')[0] || 'TerraQuest traveller';
    const avatarUrl = this.googleAvatarUrl(payload.picture);
    const passwordHash = await argon2.hash(randomUUID(), { type: argon2.argon2id });
    try {
      const user = await this.prisma.user.create({
        data: {
          fullName: name,
          email,
          passwordHash,
          avatarUrl,
          preferences: { create: { preferences: {} } },
          googleIdentity: {
            create: { googleSub: payload.sub, googleEmail: email },
          },
        },
        select: { id: true, email: true, fullName: true, avatarUrl: true },
      });
      return this.issueSession(user.id, user, userAgent);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const linkedIdentity = await this.prisma.googleIdentity.findUnique({
          where: { googleSub: payload.sub },
          include: { user: true },
        });
        if (linkedIdentity) {
          const user = linkedIdentity.user;
          return this.issueSession(
            user.id,
            { id: user.id, email: user.email, fullName: user.fullName, avatarUrl: user.avatarUrl },
            userAgent,
          );
        }
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }


  async refresh(token: string, userAgent?: string): Promise<TokenPair> {
    if (!token) throw new UnauthorizedException('Refresh token is required');
    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token is invalid or expired');
    }
    if (claims.typ !== 'refresh' || !claims.sub || !claims.sid) {
      throw new UnauthorizedException('Refresh token is invalid');
    }
    const session = await this.prisma.refreshSession.findUnique({ where: { id: claims.sid } });
    if (
      !session ||
      session.userId !== claims.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.tokenHash !== hashToken(token)
    ) {
      throw new UnauthorizedException('Refresh session is no longer active');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, email: true, fullName: true, avatarUrl: true },
    });
    if (!user) throw new UnauthorizedException('Account is unavailable');

    const nextSessionId = randomUUID();
    const tokens = await this.createTokenPair(user, nextSessionId);
    const refreshExpiresAt = this.refreshExpiry();
    const revoked = await this.prisma.refreshSession.updateMany({
      where: {
        id: session.id,
        userId: claims.sub,
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) throw new UnauthorizedException('Refresh token has already been used');
    await this.prisma.refreshSession.create({
      data: {
        id: nextSessionId,
        userId: user.id,
        tokenHash: hashToken(tokens.refreshToken),
        expiresAt: refreshExpiresAt,
        userAgent: userAgent?.slice(0, 400),
      },
    });
    return { ...tokens, user, sessionId: nextSessionId, refreshExpiresAt };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.refreshSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getSessionId(accessToken: string): Promise<string> {
    try {
      const claims = await this.jwt.verifyAsync<AccessTokenClaims>(accessToken, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      if (claims.typ !== 'access' || !claims.sid) throw new UnauthorizedException('Session is invalid');
      return claims.sid;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Session is invalid or expired');
    }
  }

  private async issueSession(
    userId: string,
    user: AuthenticatedUser,
    userAgent?: string,
  ): Promise<TokenPair> {
    const sessionId = randomUUID();
    const tokens = await this.createTokenPair(user, sessionId);
    const refreshExpiresAt = this.refreshExpiry();
    await this.prisma.refreshSession.create({
      data: {
        id: sessionId,
        userId,
        tokenHash: hashToken(tokens.refreshToken),
        expiresAt: refreshExpiresAt,
        userAgent: userAgent?.slice(0, 400),
      },
    });
    return { ...tokens, user, sessionId, refreshExpiresAt };
  }

  private async createTokenPair(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<Pick<TokenPair, 'accessToken' | 'refreshToken'>> {
    const payload: AccessTokenClaims = { sub: user.id, sid: sessionId, typ: 'access' };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.accessTtlSeconds(),
    });
    const refreshToken = await this.jwt.signAsync(
      { ...payload, typ: 'refresh' },
      {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.refreshTtlDays() * 24 * 60 * 60,
      },
    );
    return { accessToken, refreshToken };
  }

  private refreshExpiry(): Date {
    const days = this.refreshTtlDays();
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private accessTtlSeconds(): number {
    const value = this.config.get<string>('JWT_ACCESS_TTL', '15m').trim();
    const match = /^([1-9]\d*)(s|m|h|d)$/.exec(value);
    if (!match) throw new Error('JWT_ACCESS_TTL must be a positive duration such as 15m or 1h');
    const unitSeconds: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    const seconds = Number(match[1]) * unitSeconds[match[2]];
    if (!Number.isSafeInteger(seconds)) throw new Error('JWT_ACCESS_TTL is outside the supported range');
    return seconds;
  }

  private refreshTtlDays(): number {
    const days = Number(this.config.get('JWT_REFRESH_TTL_DAYS', 30));
    if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
      throw new Error('JWT_REFRESH_TTL_DAYS must be between 1 and 3650');
    }
    return days;
  }

  private googleClientIds(): string[] {
    return (this.config.get<string>('GOOGLE_CLIENT_IDS', '') ?? '')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
  }

  private googleAvatarUrl(value?: string): string | null {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (
        url.protocol !== 'https:' ||
        (url.hostname !== 'googleusercontent.com' && !url.hostname.endsWith('.googleusercontent.com'))
      ) {
        return null;
      }
      return url.toString().slice(0, 2048);
    } catch {
      return null;
    }
  }
}
