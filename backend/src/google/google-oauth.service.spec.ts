import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { GoogleOAuthService } from './google-oauth.service';
import { encryptGoogleSecret, hashOAuthState } from './google-oauth.security';

const state = 'A'.repeat(43);
const ownerState = {
  stateHash: hashOAuthState(state),
  userId: 'owner-1',
  integration: 'calendar',
  flow: 'link',
  nativeClient: false,
  encryptedVerifier: 'encrypted-verifier',
  encryptedNonce: null,
  completionHash: null,
  expiresAt: new Date(Date.now() + 60_000),
};

function makeService(overrides: Record<string, unknown> = {}) {
  const prisma = {
    googleOAuthState: {
      findUnique: jest.fn().mockResolvedValue(ownerState),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({}),
    },
    googleAuthCompletion: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    googleIdentity: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    googleCalendarWrite: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
    gmailBookingRecord: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
    },
    trip: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    googleConnection: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      ...((overrides.googleConnection as object | undefined) ?? {}),
    },
    ...overrides,
  } as unknown as PrismaService;
  const config = {
    get: jest.fn((name: string, fallback?: string) => {
      if (name === 'GOOGLE_TOKEN_ENCRYPTION_KEY') return 'a'.repeat(64);
      if (name === 'GOOGLE_OAUTH_CLIENT_ID') return 'google-client-id';
      if (name === 'GOOGLE_OAUTH_CLIENT_SECRET') return 'google-client-secret';
      if (name === 'GOOGLE_OAUTH_REDIRECT_URI') return 'https://api.example.test/api/google/oauth/callback';
      if (name === 'GOOGLE_AUTH_WEB_ORIGIN') return 'https://app.example.test';
      return fallback;
    }),
  } as unknown as ConfigService;
  const auth = {
    loginWithGoogle: jest.fn().mockResolvedValue({
      user: { id: 'user-id', email: 'person@example.test', fullName: 'Google Person' },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      sessionId: 'session-id',
      refreshExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60_000),
    }),
    logout: jest.fn(),
  } as unknown as AuthService;
  return { service: new GoogleOAuthService(prisma, config, auth), prisma, auth };
}

describe('GoogleOAuthService state and ownership protections', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects a state mismatch', async () => {
    const { service, prisma } = makeService();
    (prisma.googleOAuthState.findUnique as jest.Mock).mockResolvedValue(null);
    await expect((service as unknown as { consumeState(value: string): Promise<unknown> }).consumeState(state))
      .rejects.toThrow(UnauthorizedException);
  });

  it('preserves the authenticated owner bound to a consumed one-time state', async () => {
    const { service, prisma } = makeService();
    const consumed = await (service as unknown as { consumeState(value: string): Promise<typeof ownerState> })
      .consumeState(state);
    expect(consumed.userId).toBe('owner-1');
    expect(prisma.googleOAuthState.findUnique).toHaveBeenCalledWith({
      where: { stateHash: hashOAuthState(state) },
    });
  });

  it('rejects and removes expired state', async () => {
    const { service, prisma } = makeService();
    (prisma.googleOAuthState.findUnique as jest.Mock).mockResolvedValue({
      ...ownerState,
      expiresAt: new Date(Date.now() - 1),
    });
    await expect((service as unknown as { consumeState(value: string): Promise<unknown> }).consumeState(state))
      .rejects.toThrow(UnauthorizedException);
    expect(prisma.googleOAuthState.deleteMany).toHaveBeenCalledWith({
      where: { stateHash: hashOAuthState(state) },
    });
  });

  it('rejects replay when the one-time state was already consumed', async () => {
    const { service, prisma } = makeService();
    (prisma.googleOAuthState.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
    await expect((service as unknown as { consumeState(value: string): Promise<unknown> }).consumeState(state))
      .rejects.toThrow(UnauthorizedException);
    expect(prisma.googleOAuthState.deleteMany).toHaveBeenCalledWith({
      where: { stateHash: hashOAuthState(state), expiresAt: { gt: expect.any(Date) } },
    });
  });

  it('scopes integration lookup to the authenticated user and denies another owner', async () => {
    const { service, prisma } = makeService();
    await expect(service.calendarEvents('user-2')).rejects.toThrow(ForbiddenException);
    expect(prisma.googleConnection.findUnique).toHaveBeenCalledWith({
      where: { userId_integration: { userId: 'user-2', integration: 'calendar' } },
    });
  });

  it('returns connection status only for the authenticated user', async () => {
    const { service, prisma } = makeService();
    await service.status('user-2');
    expect(prisma.googleConnection.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-2' },
    }));
  });

  it('does not attach a Google identity if ownership changed during linking', async () => {
    const { service, prisma } = makeService({
      googleIdentity: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({
          googleSub: 'google-sub',
          userId: 'another-owner',
          googleEmail: 'person@example.test',
        }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const key = 'a'.repeat(64);
    (prisma.googleOAuthState.findUnique as jest.Mock).mockResolvedValue({
      ...ownerState,
      encryptedVerifier: encryptGoogleSecret('pkce-verifier', key),
    });
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: 'provider-access-token',
        scope: 'openid email https://www.googleapis.com/auth/calendar.events',
        expires_in: 3600,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        sub: 'google-sub',
        email: 'person@example.test',
        email_verified: true,
      }), { status: 200 }));

    await expect(service.callback('authorization-code', state)).rejects.toThrow(ConflictException);
    expect(prisma.googleConnection.upsert).not.toHaveBeenCalled();
  });

  it('releases Google identity ownership after the final integration is unlinked', async () => {
    const key = 'a'.repeat(64);
    const { service, prisma } = makeService({
      googleConnection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'connection-1',
          userId: 'owner-1',
          integration: 'calendar',
          googleSub: 'google-sub',
          encryptedAccessToken: encryptGoogleSecret('access-token', key),
          encryptedRefreshToken: encryptGoogleSecret('refresh-token', key),
          accessTokenExpiresAt: new Date(Date.now() + 60_000),
        }),
        findMany: jest.fn().mockResolvedValue([{ integration: 'calendar' }]),
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));

    await expect(service.unlink('owner-1', 'calendar')).resolves.toMatchObject({
      disconnected: true,
      revocation: 'confirmed',
    });
    expect(prisma.googleIdentity.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'owner-1', googleSub: 'google-sub' },
    });
  });

  it('starts Google sign-in with server-generated state, nonce, PKCE, and the fixed callback', async () => {
    const { service, prisma } = makeService();
    const result = await service.startSignIn(true);
    const url = new URL(result.authorizationUrl);
    const [persisted] = (prisma.googleOAuthState.create as jest.Mock).mock.calls[0];
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('redirect_uri')).toBe('https://api.example.test/api/google/oauth/callback');
    expect(url.searchParams.get('scope')).toBe('openid email');
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(url.searchParams.get('nonce')).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.completionToken).toMatch(/^[A-Za-z0-9_-]{40,64}$/);
    expect(persisted.data).toMatchObject({
      userId: null,
      integration: null,
      flow: 'signin',
      nativeClient: true,
    });
    expect(persisted.data.stateHash).toBe(hashOAuthState(url.searchParams.get('state')!));
    expect(persisted.data.completionHash).toBe(hashOAuthState(result.completionToken!));
    expect(persisted.data.encryptedNonce).not.toContain(url.searchParams.get('nonce'));
    expect(persisted.data.encryptedVerifier).not.toContain(url.searchParams.get('code_challenge'));
  });

  it('rejects OIDC sign-in when the ID token nonce does not match server state', async () => {
    const nonce = 'N'.repeat(43);
    const signInState = {
      ...ownerState,
      userId: null,
      integration: null,
      flow: 'signin',
      encryptedVerifier: encryptGoogleSecret('pkce-verifier', 'a'.repeat(64)),
      encryptedNonce: encryptGoogleSecret(nonce, 'a'.repeat(64)),
      completionHash: null,
    };
    const { service, prisma, auth } = makeService();
    (prisma.googleOAuthState.findUnique as jest.Mock).mockResolvedValue(signInState);
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: 'provider-access-token',
        id_token: 'provider-id-token',
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        aud: 'google-client-id',
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 60),
        nonce: 'different-nonce',
        sub: 'google-sub',
        email: 'person@example.test',
        email_verified: 'true',
      })));

    await expect(service.callback('authorization-code', state)).rejects.toThrow(UnauthorizedException);
    expect(auth.loginWithGoogle).not.toHaveBeenCalled();
  });

  it('creates a native session only after Google verifies the server OIDC nonce', async () => {
    const key = 'a'.repeat(64);
    const nonce = 'N'.repeat(43);
    const completionToken = 'C'.repeat(43);
    const signInState = {
      ...ownerState,
      userId: null,
      integration: null,
      flow: 'signin',
      nativeClient: true,
      encryptedVerifier: encryptGoogleSecret('pkce-verifier', key),
      encryptedNonce: encryptGoogleSecret(nonce, key),
      completionHash: hashOAuthState(completionToken),
    };
    const { service, prisma, auth } = makeService();
    (prisma.googleOAuthState.findUnique as jest.Mock).mockResolvedValue(signInState);
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: 'provider-access-token',
        id_token: 'provider-id-token',
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        aud: 'google-client-id',
        iss: 'accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 60),
        nonce,
        sub: 'google-sub',
        email: 'person@example.test',
        email_verified: 'true',
        name: 'Google Person',
      })));

    await expect(service.callback('authorization-code', state, undefined, 'TerraQuest native'))
      .resolves.toEqual({ flow: 'signin', nativeClient: true, completed: true });
    expect(auth.loginWithGoogle).toHaveBeenCalledWith({
      sub: 'google-sub',
      email: 'person@example.test',
      fullName: 'Google Person',
    }, 'TerraQuest native');
    const [{ data }] = (prisma.googleAuthCompletion.create as jest.Mock).mock.calls[0];
    expect(data.tokenHash).toBe(hashOAuthState(completionToken));
    expect(data.encryptedPayload).not.toContain('refresh-token');

    (prisma.googleAuthCompletion.findUnique as jest.Mock).mockResolvedValue({
      tokenHash: data.tokenHash,
      encryptedPayload: data.encryptedPayload,
      expiresAt: data.expiresAt,
    });
    await expect(service.completeSignIn(completionToken)).resolves.toMatchObject({
      user: { id: 'user-id' },
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
  });

  it('requires explicit user confirmation before importing Gmail metadata', async () => {
    const { service, prisma } = makeService();
    await expect(service.importGmailBooking('owner-1', {
      messageId: 'message-id',
      tripId: 'trip-id',
      confirm: false,
    })).rejects.toThrow(BadRequestException);
    expect(prisma.googleConnection.findUnique).not.toHaveBeenCalled();
  });

  it('rejects invalid calendar event times before making a provider request', async () => {
    const { service, prisma } = makeService();
    await expect(service.createCalendarEvent('owner-1', {
      idempotencyKey: 'calendar-event-key-01',
      tripId: '4e649cb3-b2e1-4c0c-8e2c-41414335ed25',
      summary: 'Airport transfer',
      startAt: '2026-12-11T12:00:00Z',
      endAt: '2026-12-11T11:00:00Z',
    })).rejects.toThrow(BadRequestException);
    expect(prisma.googleConnection.findUnique).not.toHaveBeenCalled();
  });

  it('returns an existing calendar write for the same trip and idempotency key', async () => {
    const tripId = '4e649cb3-b2e1-4c0c-8e2c-41414335ed25';
    const startAt = '2026-12-11T09:00:00+05:30';
    const endAt = '2026-12-11T10:00:00+05:30';
    const requestHash = createHash('sha256')
      .update(JSON.stringify([tripId, 'Airport transfer', new Date(startAt).toISOString(), new Date(endAt).toISOString(), null]))
      .digest('hex');
    const { service, prisma } = makeService();
    (prisma.trip.findFirst as jest.Mock).mockResolvedValue({ id: tripId, name: 'Japan' });
    (prisma.googleCalendarWrite.findUnique as jest.Mock).mockResolvedValue({
      googleEventId: 'provider-event-id',
      tripId,
      requestHash,
    });

    await expect(service.createCalendarEvent('owner-1', {
      idempotencyKey: 'calendar-event-key-01',
      tripId,
      summary: 'Airport transfer',
      startAt,
      endAt,
    })).resolves.toEqual({ eventId: 'provider-event-id', tripId, created: false });
    expect(prisma.googleConnection.findUnique).not.toHaveBeenCalled();
    expect(prisma.googleCalendarWrite.create).not.toHaveBeenCalled();
  });

  it('rejects reusing a calendar idempotency key with changed event details', async () => {
    const tripId = '4e649cb3-b2e1-4c0c-8e2c-41414335ed25';
    const { service, prisma } = makeService();
    (prisma.trip.findFirst as jest.Mock).mockResolvedValue({ id: tripId, name: 'Japan' });
    (prisma.googleCalendarWrite.findUnique as jest.Mock).mockResolvedValue({
      googleEventId: 'provider-event-id',
      tripId,
      requestHash: 'different-request-hash',
    });

    await expect(service.createCalendarEvent('owner-1', {
      idempotencyKey: 'calendar-event-key-01',
      tripId,
      summary: 'Changed event',
      startAt: '2026-12-11T09:00:00Z',
      endAt: '2026-12-11T10:00:00Z',
    })).rejects.toThrow(ConflictException);
    expect(prisma.googleConnection.findUnique).not.toHaveBeenCalled();
  });

  it('saves only exact, user-selected Gmail metadata to the selected trip', async () => {
    const key = 'a'.repeat(64);
    const tripId = '4e649cb3-b2e1-4c0c-8e2c-41414335ed25';
    const { service, prisma } = makeService({
      googleConnection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'connection-1',
          userId: 'owner-1',
          integration: 'gmail',
          scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
          encryptedAccessToken: encryptGoogleSecret('gmail-access-token', key),
          encryptedRefreshToken: null,
          accessTokenExpiresAt: new Date(Date.now() + 60 * 60_000),
        }),
      },
    });
    (prisma.trip.findFirst as jest.Mock).mockResolvedValue({ id: tripId });
    (prisma.gmailBookingRecord.create as jest.Mock).mockImplementation(({ data }) => Promise.resolve(data));
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      id: 'selected-message',
      snippet: 'Your reservation confirmation',
      payload: { headers: [
        { name: 'Subject', value: 'Flight itinerary' },
        { name: 'From', value: 'Airline <travel@example.test>' },
        { name: 'Date', value: 'Tue, 10 Dec 2026 10:00:00 +0000' },
      ] },
    })));

    const result = await service.importGmailBooking('owner-1', {
      messageId: 'selected-message',
      tripId,
      confirm: true,
    });
    expect(result.imported).toBe(true);
    expect(prisma.gmailBookingRecord.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'owner-1',
        tripId,
        gmailMessageId: 'selected-message',
        subject: 'Flight itinerary',
        from: 'Airline <travel@example.test>',
        messageDate: 'Tue, 10 Dec 2026 10:00:00 +0000',
        snippet: 'Your reservation confirmation',
      }),
    });
  });

  it('restores a validated Drive snapshot only into the authenticated user account', async () => {
    const key = 'a'.repeat(64);
    const transaction = {
      trip: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      tripActivity: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
      expense: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
      savedPlace: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
      travelJournalEntry: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const { service, prisma } = makeService({
      googleConnection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'connection-1',
          userId: 'owner-1',
          integration: 'drive',
          scopes: ['https://www.googleapis.com/auth/drive.appdata'],
          encryptedAccessToken: encryptGoogleSecret('access-token', key),
          encryptedRefreshToken: null,
          accessTokenExpiresAt: new Date(Date.now() + 60 * 60_000),
        }),
      },
      $transaction: jest.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction)),
    });
    const backup = {
      format: 'terraquest-backup',
      version: 1,
      userId: 'owner-1',
      trips: [{
        id: 'source-trip-id',
        name: 'Trip',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-02T00:00:00.000Z',
        travellers: 1,
        budget: '100.00',
        currency: 'USD',
        countryCodes: ['US'],
        accommodation: {},
        transport: {},
        notes: '',
        activities: [],
      }],
      expenses: [],
      savedPlaces: [],
      journalEntries: [],
    };
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        parents: ['appDataFolder'],
        mimeType: 'application/json',
        size: String(Buffer.byteLength(JSON.stringify(backup))),
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify(backup)));

    await expect(service.restoreFromDrive('owner-1', 'drive-file-1', true)).resolves.toEqual({
      confirmed: true,
      restored: { trips: 1, activities: 0, expenses: 0, savedPlaces: 0, journalEntries: 0 },
    });
    expect(transaction.trip.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ userId: 'owner-1', name: 'Trip' })],
    }));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
