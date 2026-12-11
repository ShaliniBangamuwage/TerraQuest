import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleOAuthService } from './google-oauth.service';
import { encryptGoogleSecret, hashOAuthState } from './google-oauth.security';

const state = 'A'.repeat(43);
const ownerState = {
  stateHash: hashOAuthState(state),
  userId: 'owner-1',
  integration: 'calendar',
  encryptedVerifier: 'encrypted-verifier',
  expiresAt: new Date(Date.now() + 60_000),
};

function makeService(overrides: Record<string, unknown> = {}) {
  const prisma = {
    googleOAuthState: {
      findUnique: jest.fn().mockResolvedValue(ownerState),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    googleConnection: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      ...((overrides.googleConnection as object | undefined) ?? {}),
    },
    ...overrides,
  } as unknown as PrismaService;
  const config = {
    get: jest.fn((name: string, fallback?: string) => {
      if (name === 'GOOGLE_TOKEN_ENCRYPTION_KEY') return 'a'.repeat(64);
      return fallback;
    }),
  } as unknown as ConfigService;
  return { service: new GoogleOAuthService(prisma, config), prisma };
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
