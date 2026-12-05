import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import type { AccessTokenClaims, AuthenticatedUser } from './auth.types';

type AuthRequest = Request & { user?: AuthenticatedUser; cookies?: Record<string, string> };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const token = bearer ?? request.cookies?.access_token;
    if (!token) throw new UnauthorizedException('Authentication is required');

    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch (error) {
      throw new UnauthorizedException('Session is invalid or expired');
    }
    if (claims.typ !== 'access' || !claims.sub || !claims.sid) {
      throw new UnauthorizedException('Invalid access token');
    }
    const session = await this.prisma.refreshSession.findUnique({
      where: { id: claims.sid },
      select: { userId: true, expiresAt: true, revokedAt: true },
    });
    if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Session is no longer active');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, email: true, fullName: true },
    });
    if (!user) throw new UnauthorizedException('Account is unavailable');
    request.user = user;
    return true;
  }
}

export function getAuthenticatedUser(request: AuthRequest): AuthenticatedUser {
  if (!request.user) throw new UnauthorizedException('Authentication is required');
  return request.user;
}
