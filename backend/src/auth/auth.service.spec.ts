import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { GoogleIdentityVerifier } from './google-identity-verifier';

describe('AuthService', () => {
  let module: TestingModule;
  let service: AuthService;
  const prisma = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    googleIdentity: {
      findUnique: jest.fn(),
    },
    refreshSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const googleIdentityVerifier = { verify: jest.fn() };
  const jwt = { signAsync: jest.fn(), verifyAsync: jest.fn() };
  const config = {
    getOrThrow: jest.fn((key: string) => key),
    get: jest.fn((_key: string, defaultValue: string | number) => defaultValue),
  };
  const verifiedGooglePayload = {
    sub: 'google-subject',
    email: 'TRAVEL@example.com',
    email_verified: true,
    name: 'Terra Explorer',
    picture: 'https://lh3.googleusercontent.com/profile-photo',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: GoogleIdentityVerifier, useValue: googleIdentityVerifier },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('hashes a new password and normalizes the email before persistent creation', async () => {
    prisma.user.create.mockImplementation(async ({ data }) => ({
      id: 'user-id',
      email: data.email,
      fullName: data.fullName,
    }));

    await service.register({
      fullName: '  Terra Explorer ',
      email: ' TRAVEL@EXAMPLE.COM ',
      password: 'StrongPass9!',
      confirmPassword: 'StrongPass9!',
    });

    const [{ data }] = prisma.user.create.mock.calls[0];
    expect(data.email).toBe('travel@example.com');
    expect(data.fullName).toBe('Terra Explorer');
    expect(data.passwordHash).not.toBe('StrongPass9!');
    await expect(argon2.verify(data.passwordHash, 'StrongPass9!')).resolves.toBe(true);
  });

  it('returns a conflict for a duplicate email', async () => {
    prisma.user.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('duplicate', {
      code: 'P2002',
      clientVersion: 'test',
    }));

    await expect(service.register({
      fullName: 'Terra Explorer',
      email: 'travel@example.com',
      password: 'StrongPass9!',
      confirmPassword: 'StrongPass9!',
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates a hashed refresh session after authenticating the registered account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'travel@example.com',
      fullName: 'Terra Explorer',
      passwordHash: await argon2.hash('StrongPass9!'),
    });
    jwt.signAsync.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');
    prisma.refreshSession.create.mockResolvedValue({});

    const result = await service.login({
      email: ' TRAVEL@EXAMPLE.COM ',
      password: 'StrongPass9!',
    }, 'test-client');

    expect(result.user).toEqual({ id: 'user-id', email: 'travel@example.com', fullName: 'Terra Explorer' });
    expect(result.accessToken).toBe('access-token');
    const [{ data }] = prisma.refreshSession.create.mock.calls[0];
    expect(data.tokenHash).not.toBe(result.refreshToken);
    expect(data.userAgent).toBe('test-client');
  });

  it('rejects invalid credentials without creating a session', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.login({ email: 'unknown@example.com', password: 'incorrect' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.refreshSession.create).not.toHaveBeenCalled();
  });

  it('creates a Google account only from a verified token and issues a TerraQuest session', async () => {
    config.get.mockImplementation((key: string, defaultValue: string | number) =>
      key === 'GOOGLE_CLIENT_IDS' ? 'terraquest-web-client' : defaultValue,
    );
    googleIdentityVerifier.verify.mockResolvedValue(verifiedGooglePayload);
    prisma.googleIdentity.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }) => ({
      id: 'google-user',
      email: data.email,
      fullName: data.fullName,
      avatarUrl: data.avatarUrl,
    }));
    prisma.refreshSession.create.mockResolvedValue({});
    jwt.signAsync.mockResolvedValueOnce('google-access').mockResolvedValueOnce('google-refresh');

    const result = await service.loginWithGoogle('verified-google-id-token', 'google-client');

    expect(service.isGoogleClientConfigured('terraquest-web-client')).toBe(true);
    expect(googleIdentityVerifier.verify).toHaveBeenCalledWith(
      'verified-google-id-token',
      ['terraquest-web-client'],
    );
    expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        email: 'travel@example.com',
        fullName: 'Terra Explorer',
        avatarUrl: 'https://lh3.googleusercontent.com/profile-photo',
        googleIdentity: { create: { googleSub: 'google-subject', googleEmail: 'travel@example.com' } },
      }),
    }));
    expect(result.user).toMatchObject({
      id: 'google-user',
      email: 'travel@example.com',
      avatarUrl: 'https://lh3.googleusercontent.com/profile-photo',
    });
    expect(result.accessToken).toBe('google-access');
  });

  it('does not silently link a Google identity to an existing password account', async () => {
    config.get.mockImplementation((key: string, defaultValue: string | number) =>
      key === 'GOOGLE_CLIENT_IDS' ? 'terraquest-web-client' : defaultValue,
    );
    googleIdentityVerifier.verify.mockResolvedValue({
      ...verifiedGooglePayload,
      sub: 'new-google-subject',
      email: 'existing@example.com',
    });
    prisma.googleIdentity.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

    await expect(service.loginWithGoogle('verified-google-id-token'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.refreshSession.create).not.toHaveBeenCalled();
  });

  it('rejects Google identities with an unverified email', async () => {
    config.get.mockImplementation((key: string, defaultValue: string | number) =>
      key === 'GOOGLE_CLIENT_IDS' ? 'terraquest-web-client' : defaultValue,
    );
    googleIdentityVerifier.verify.mockResolvedValue({
      ...verifiedGooglePayload,
      sub: 'unverified-google-subject',
      email: 'unverified@example.com',
      email_verified: false,
    });

    await expect(service.loginWithGoogle('unverified-google-id-token'))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('rotates refresh sessions without an interactive transaction', async () => {
    const refreshToken = 'refresh-token';
    jwt.verifyAsync.mockResolvedValue({
      typ: 'refresh',
      sub: 'user-id',
      sid: 'session-id',
    });
    prisma.refreshSession.findUnique.mockResolvedValue({
      id: 'session-id',
      userId: 'user-id',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      tokenHash: createHash('sha256').update(refreshToken).digest('hex'),
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'travel@example.com',
      fullName: 'Terra Explorer',
    });
    prisma.refreshSession.updateMany.mockResolvedValue({ count: 1 });
    prisma.refreshSession.create.mockResolvedValue({});
    jwt.signAsync
      .mockResolvedValueOnce('next-access-token')
      .mockResolvedValueOnce('next-refresh-token');

    await expect(service.refresh(refreshToken, 'runtime-check')).resolves.toMatchObject({
      accessToken: 'next-access-token',
      refreshToken: 'next-refresh-token',
    });
    expect(prisma.refreshSession.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.refreshSession.create).toHaveBeenCalledTimes(1);
  });

});
