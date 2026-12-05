import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { ReelInteractionType, type Prisma } from '@prisma/client';
import type { PixabayMediaService } from '../media/pixabay-media.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReelsService } from './reels.service';
import type { ReelInteractionDto } from './reels.dto';

function createService() {
  const categoryInterest = {
    findUnique: jest.fn().mockResolvedValue(null),
    upsert: jest.fn().mockResolvedValue({}),
  };
  const txMock = {
    reel: {
      findUnique: jest.fn(async ({ where }: { where: { providerId: string } }) => ({
        id: `reel-${where.providerId}`,
        providerId: where.providerId,
        countryCode: null,
        countryName: null,
        region: null,
        category: 'mountain',
      })),
    },
    reelInteraction: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
    reelWatchHistory: {
      upsert: jest.fn().mockResolvedValue({}),
    },
    savedReel: {
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    userCategoryInterest: categoryInterest,
  };
  const tx = txMock as unknown as Prisma.TransactionClient;
  const batchSizes: number[] = [];
  const transaction = jest.fn(async (callback: (client: Prisma.TransactionClient) => Promise<number>) => {
    const before = txMock.reelInteraction.create.mock.calls.length;
    const result = await callback(tx);
    batchSizes.push(txMock.reelInteraction.create.mock.calls.length - before);
    return result;
  });
  const prisma = { $transaction: transaction } as unknown as PrismaService;
  const media = { searchReels: jest.fn() } as unknown as PixabayMediaService;
  const config = {
    get: jest.fn((_key: string, defaultValue: number) => defaultValue),
  } as unknown as ConfigService;
  return {
    service: new ReelsService(prisma, media, config),
    tx: txMock,
    batchSizes,
    categoryInterest,
    transaction,
  };
}

function contextEvent(idempotencyKey: string): ReelInteractionDto {
  return { idempotencyKey, event: ReelInteractionType.ATLAS_REGION };
}

function reelEvent(
  idempotencyKey: string,
  event: ReelInteractionType,
  providerId: string,
  watchDurationMs?: number,
): ReelInteractionDto {
  return {
    idempotencyKey,
    event,
    providerId,
    ...(watchDurationMs !== undefined ? { watchDurationMs } : {}),
  };
}

describe('ReelsService interactions', () => {
  it('splits queued interactions into short, retry-safe transactions', async () => {
    const { service, batchSizes } = createService();
    const events = Array.from({ length: 11 }, (_, index) => contextEvent(`event-${index}`));

    await expect(service.recordEvents('user-id', events)).resolves.toEqual({ accepted: 11, received: 11 });
    expect(batchSizes).toEqual([5, 5, 1]);
  });

  it('scales category interest by actual watch duration and stores watch history deltas', async () => {
    const { service, tx, categoryInterest } = createService();

    await service.recordEvents('user-id', [
      reelEvent('watch-short', ReelInteractionType.WATCH_PROGRESS, '1001', 10_000),
      reelEvent('watch-long', ReelInteractionType.WATCH_PROGRESS, '1002', 20_000),
    ]);

    const createdScores = categoryInterest.upsert.mock.calls.map(([args]) => args.create.score);
    expect(createdScores).toEqual([0.6, 1.2]);
    expect(tx.reelWatchHistory.upsert).toHaveBeenCalledTimes(2);
    expect(tx.reelWatchHistory.upsert.mock.calls.map(([args]) => args.update.watchDurationMs.increment))
      .toEqual([10_000, 20_000]);
  });

  it('persists like, save, and skip interest weights', async () => {
    const { service, tx, categoryInterest } = createService();

    await service.recordEvents('user-id', [
      reelEvent('like', ReelInteractionType.LIKE, '2001'),
      reelEvent('save', ReelInteractionType.SAVE, '2002'),
      reelEvent('skip', ReelInteractionType.QUICK_SKIP, '2003'),
    ]);

    expect(categoryInterest.upsert.mock.calls.map(([args]) => args.create.score)).toEqual([3, 4, -0.75]);
    expect(tx.savedReel.upsert).toHaveBeenCalledTimes(1);
    expect(tx.reelInteraction.create).toHaveBeenCalledTimes(3);
  });

  it('returns a retryable service error when a database transaction expires', async () => {
    const { service, transaction } = createService();
    transaction.mockRejectedValueOnce(Object.assign(new Error('expired transaction'), { code: 'P2028' }));

    await expect(service.recordEvents('user-id', [contextEvent('expired-event')]))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
