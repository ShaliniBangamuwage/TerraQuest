import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ReelInteractionType, type Prisma, type Reel } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { getTransientPrismaCode } from '../prisma/is-transient-prisma-error';
import { PixabayMediaService, type PixabayReel } from '../media/pixabay-media.service';
import type {
  ReelFeedQueryDto,
  ReelInteractionDto,
  ReelPreferenceDto,
  UpdateReelPreferencesDto,
} from './reels.dto';

const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const RECENTLY_WATCHED_DAYS = 21;
const INTEREST_HALF_LIFE_DAYS = 14;
const FEED_PAGE_SIZE = 12;
const INTERACTION_TRANSACTION_BATCH_SIZE = 5;
const contextOnlyEvents = new Set<ReelInteractionType>([
  ReelInteractionType.COUNTRY_SEARCH,
  ReelInteractionType.COUNTRY_DETAIL,
  ReelInteractionType.FAVOURITE_COUNTRY,
  ReelInteractionType.ATLAS_REGION,
]);
const watchEvents = new Set<ReelInteractionType>([
  ReelInteractionType.IMPRESSION,
  ReelInteractionType.WATCH_PROGRESS,
  ReelInteractionType.WATCH_COMPLETE,
  ReelInteractionType.REPLAY,
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type FeedReason = 'personalized' | 'related' | 'discovery' | 'exploration';
type FeedSeed = {
  query: string;
  reason: FeedReason;
  countryCode: string | null;
  countryName: string | null;
  region: string | null;
  category: string;
};
type ReelView = {
  id: string;
  providerId: string;
  videoUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  creator: string;
  tags: string[];
  countryCode: string | null;
  countryName: string | null;
  region: string | null;
  category: string;
  durationSeconds: number;
  width: number;
  height: number;
  discoveredAt: Date;
  isSaved?: boolean;
  recommendationReason?: FeedReason;
};
type Cursor = { sessionId: string; page: number };
type UserInterestMaps = {
  countries: Map<string, number>;
  regions: Map<string, number>;
  categories: Map<string, number>;
  notInterested: Set<string>;
  recentlyWatched: Set<string>;
  saved: Set<string>;
};

async function mapInBatches<T, R>(
  values: T[],
  batchSize: number,
  operation: (value: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let offset = 0; offset < values.length; offset += batchSize) {
    results.push(...await Promise.all(values.slice(offset, offset + batchSize).map(operation)));
  }
  return results;
}

const interactionWeights: Partial<Record<ReelInteractionType, number>> = {
  IMPRESSION: 0.1,
  WATCH_PROGRESS: 0.6,
  WATCH_COMPLETE: 2,
  REPLAY: 1.5,
  LIKE: 3,
  UNLIKE: -1,
  SAVE: 4,
  UNSAVE: -1,
  SHARE: 2.5,
  QUICK_SKIP: -0.75,
  NOT_INTERESTED: -5,
  COUNTRY_SEARCH: 0.5,
  COUNTRY_DETAIL: 1.5,
  FAVOURITE_COUNTRY: 3,
  ATLAS_REGION: 0.75,
};

const discoveryTopics = [
  'coastal rail journeys',
  'mountain villages',
  'island culture',
  'urban architecture',
  'wildlife conservation',
  'local food markets',
  'national parks',
  'historic city walks',
  'desert landscapes',
  'waterfall trails',
  'traditional festivals',
  'scenic train travel',
];

const safeFallbackTopics = ['coastal travel', 'mountain travel', 'historic cities', 'national parks'];
const destinationAliases: Record<string, { code: string; name: string }> = {
  australia: { code: 'AUS', name: 'Australia' },
  brazil: { code: 'BRA', name: 'Brazil' },
  canada: { code: 'CAN', name: 'Canada' },
  china: { code: 'CHN', name: 'China' },
  egypt: { code: 'EGY', name: 'Egypt' },
  france: { code: 'FRA', name: 'France' },
  germany: { code: 'DEU', name: 'Germany' },
  greece: { code: 'GRC', name: 'Greece' },
  india: { code: 'IND', name: 'India' },
  indonesia: { code: 'IDN', name: 'Indonesia' },
  italy: { code: 'ITA', name: 'Italy' },
  japan: { code: 'JPN', name: 'Japan' },
  mexico: { code: 'MEX', name: 'Mexico' },
  morocco: { code: 'MAR', name: 'Morocco' },
  nepal: { code: 'NPL', name: 'Nepal' },
  'new zealand': { code: 'NZL', name: 'New Zealand' },
  peru: { code: 'PER', name: 'Peru' },
  portugal: { code: 'PRT', name: 'Portugal' },
  spain: { code: 'ESP', name: 'Spain' },
  thailand: { code: 'THA', name: 'Thailand' },
  turkey: { code: 'TUR', name: 'Turkey' },
  'united states': { code: 'USA', name: 'United States' },
};

@Injectable()
export class ReelsService {
  private readonly logger = new Logger(ReelsService.name);
  private readonly personalizedWeight: number;
  private readonly relatedWeight: number;
  private readonly discoveryWeight: number;
  private readonly experimentWeight: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: PixabayMediaService,
    private readonly config: ConfigService,
  ) {
    this.personalizedWeight = this.readWeight('REELS_PERSONALIZED_WEIGHT', 60);
    this.relatedWeight = this.readWeight('REELS_RELATED_WEIGHT', 20);
    this.discoveryWeight = this.readWeight('REELS_DISCOVERY_WEIGHT', 15);
    this.experimentWeight = this.readWeight('REELS_EXPLORATION_WEIGHT', 5);
    if (this.personalizedWeight + this.relatedWeight + this.discoveryWeight + this.experimentWeight !== 100) {
      throw new Error('REELS_*_WEIGHT values must add up to 100');
    }
  }

  async getFeed(userId: string, query: ReelFeedQueryDto, refresh = false) {
    try {
      return await this.getPersonalizedFeed(userId, query, refresh);
    } catch (error) {
      const code = getTransientPrismaCode(error);
      if (!code) throw error;
      this.logger.warn(`Personalized feed database request failed (${code}); use live discovery fallback.`);
      throw new ServiceUnavailableException('Personalized recommendations are temporarily unavailable.');
    }
  }

  private async getPersonalizedFeed(userId: string, query: ReelFeedQueryDto, refresh: boolean) {
    const limit = query.limit ?? FEED_PAGE_SIZE;
    const cursor = refresh ? null : this.decodeCursor(query.cursor);
    const now = new Date();
    let session = cursor
      ? await this.prisma.feedSession.findFirst({
        where: { id: cursor.sessionId, userId, expiresAt: { gt: now } },
      })
      : null;

    if (cursor && !session) throw new NotFoundException('This reel feed has expired. Refresh to discover more.');
    let page = cursor?.page ?? 1;
    if (!session) {
      const seed = await this.buildSeed(userId, 0);
      session = await this.prisma.feedSession.create({
        data: {
          userId,
          query: seed.query,
          queryCountryCode: seed.countryCode,
          queryRegion: seed.region,
          queryCategory: seed.category,
          queryReason: seed.reason,
          isRefresh: refresh,
          expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        },
      });
      page = 1;
    }

    const existingPage = await this.prisma.feedSessionItem.findMany({
      where: { feedSessionId: session.id, page },
      orderBy: { position: 'asc' },
      include: { reel: true },
    });
    if (existingPage.length) {
      return this.feedResponse(
        existingPage.map(item => this.toReelView(item.reel, session?.queryReason as FeedReason)),
        session,
        page,
        limit,
      );
    }
    if (!session.hasMore) return this.feedResponse([], session, page, limit);

    const interests = await this.loadInterests(userId);
    const delivered = await this.prisma.feedSessionItem.findMany({
      where: { feedSessionId: session.id },
      select: { reelId: true },
    });
    const deliveredIds = new Set(delivered.map(item => item.reelId));
    const selected: { reel: ReelView; dbId: string; reason: FeedReason }[] = [];
    let candidateSeed: FeedSeed = {
      query: session.query,
      reason: this.asReason(session.queryReason),
      countryCode: session.queryCountryCode,
      countryName: null,
      region: session.queryRegion,
      category: session.queryCategory ?? 'travel',
    };
    let nextProviderPage = session.providerPage;
    let providerExhausted = false;

    for (let attempt = 0; attempt < 3 && selected.length < limit; attempt += 1) {
      if (attempt > 0) candidateSeed = await this.buildSeed(userId, session.deliveredCount + attempt);
      let candidates: PixabayReel[];
      try {
        candidates = await this.media.searchReels(candidateSeed.query, '30', String(nextProviderPage));
      } catch (error) {
        if (error instanceof ServiceUnavailableException) {
          if (selected.length) break;
          throw error;
        }
        throw error;
      }

      nextProviderPage += 1;
      if (!candidates.length) {
        providerExhausted = true;
        continue;
      }
      providerExhausted = false;

      const reels = await mapInBatches(
        candidates,
        5,
        candidate => this.persistProviderReel(candidate, candidateSeed),
      );
      const fresh = reels.filter(reel => !deliveredIds.has(reel.id));
      const ranked = this.rankCandidates(fresh, interests, candidateSeed);
      for (const candidate of this.diversify(ranked)) {
        const view = this.toReelView(candidate, candidateSeed.reason);
        if (
          interests.notInterested.has(view.id) ||
          interests.recentlyWatched.has(view.id)
        ) continue;
        selected.push({ reel: view, dbId: candidate.id, reason: candidateSeed.reason });
        deliveredIds.add(candidate.id);
        if (selected.length >= limit) break;
      }
    }

    const deduplicated = selected.filter((item, index, list) =>
      list.findIndex(other => other.dbId === item.dbId) === index,
    ).slice(0, limit);
    const hasMore = deduplicated.length > 0 && !providerExhausted;
    const nextSeed = await this.buildSeed(userId, session.deliveredCount + deduplicated.length);

    const persistedPage = await this.prisma.$transaction(async tx => {
      const inserted = deduplicated.length
        ? await tx.feedSessionItem.createMany({
          data: deduplicated.map((item, index) => ({
            feedSessionId: session!.id,
            reelId: item.dbId,
            page,
            position: session!.deliveredCount + index,
          })),
          skipDuplicates: true,
        })
        : { count: 0 };
      const items = await tx.feedSessionItem.findMany({
        where: { feedSessionId: session!.id, page },
        orderBy: { position: 'asc' },
        include: { reel: true },
      });
      const updatedSession = inserted.count > 0 || items.length === 0
        ? await tx.feedSession.update({
          where: { id: session!.id },
          data: {
            deliveredCount: { increment: inserted.count },
            providerPage: nextProviderPage,
            hasMore: items.length > 0 && hasMore,
            query: nextSeed.query,
            queryCountryCode: nextSeed.countryCode,
            queryRegion: nextSeed.region,
            queryCategory: nextSeed.category,
            queryReason: nextSeed.reason,
          },
        })
        : await tx.feedSession.findUniqueOrThrow({ where: { id: session!.id } });
      return { items, session: updatedSession };
    });

    return this.feedResponse(
      persistedPage.items.map(item => this.toReelView(item.reel, candidateSeed.reason)),
      persistedPage.session,
      page,
      limit,
    );
  }

  async recordEvents(userId: string, events: ReelInteractionDto[]) {
    const validEvents = this.normalizeEvents(events);
    if (!validEvents.length) return { accepted: 0, received: events.length };
    let recorded = 0;
    for (let offset = 0; offset < validEvents.length; offset += INTERACTION_TRANSACTION_BATCH_SIZE) {
      const batch = validEvents.slice(offset, offset + INTERACTION_TRANSACTION_BATCH_SIZE);
      try {
        recorded += await this.prisma.$transaction(
          tx => this.recordEventBatch(tx, userId, batch),
          { timeout: 15_000 },
        );
      } catch (error) {
        const code = getTransientPrismaCode(error);
        if (!code) throw error;
        this.logger.warn(`Reel interaction batch failed (${code}); idempotent events can be retried.`);
        throw new ServiceUnavailableException('Reel activity could not be saved yet. Queued activity will retry.');
      }
    }
    return { accepted: recorded, received: events.length };
  }

  private normalizeEvents(events: ReelInteractionDto[]): ReelInteractionDto[] {
    const seen = new Set<string>();
    const normalized: ReelInteractionDto[] = [];
    for (const event of events) {
      if (!event || !Object.values(ReelInteractionType).includes(event.event)) continue;
      const idempotencyKey = typeof event.idempotencyKey === 'string' && UUID_PATTERN.test(event.idempotencyKey)
        ? event.idempotencyKey
        : randomUUID();
      if (seen.has(idempotencyKey)) continue;
      seen.add(idempotencyKey);
      const providerId = typeof event.providerId === 'string' && /^\d{1,20}$/.test(event.providerId)
        ? event.providerId
        : undefined;
      const countryCode = typeof event.countryCode === 'string' && /^[A-Z]{3}$/.test(event.countryCode)
        ? event.countryCode
        : undefined;
      const feedSessionId = typeof event.feedSessionId === 'string' && UUID_PATTERN.test(event.feedSessionId)
        ? event.feedSessionId
        : undefined;
      normalized.push({
        ...event,
        idempotencyKey,
        providerId,
        countryCode,
        feedSessionId,
        watchDurationMs: typeof event.watchDurationMs === 'number'
          ? Math.max(0, Math.min(120_000, Math.round(event.watchDurationMs)))
          : undefined,
        completionPercentage: typeof event.completionPercentage === 'number'
          ? Math.max(0, Math.min(100, event.completionPercentage))
          : undefined,
      });
    }
    return normalized;
  }

  private async recordEventBatch(
    tx: Prisma.TransactionClient,
    userId: string,
    events: ReelInteractionDto[],
  ): Promise<number> {
    let recorded = 0;
    for (const event of events) {
        const needsReel = !contextOnlyEvents.has(event.event);
        if (needsReel && !event.providerId) continue;

        const reel = event.providerId
          ? await tx.reel.findUnique({ where: { providerId: event.providerId } })
          : null;
        if (event.providerId && !reel) continue;
        if (event.feedSessionId) {
          const feedSession = await tx.feedSession.findFirst({
            where: { id: event.feedSessionId, userId },
            select: { id: true },
          });
          if (!feedSession) continue;
        }
        const existing = await tx.reelInteraction.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey: event.idempotencyKey } },
          select: { id: true },
        });
        if (existing) continue;

        try {
          await tx.reelInteraction.create({
            data: {
              userId,
              ...(reel ? { reelId: reel.id } : {}),
              event: event.event,
              idempotencyKey: event.idempotencyKey,
              countryCode: event.countryCode ?? reel?.countryCode,
              countryName: event.countryName ?? reel?.countryName,
              region: event.region ?? reel?.region,
              category: event.category ?? reel?.category,
              searchQuery: event.searchQuery?.slice(0, 80),
              watchDurationMs: event.watchDurationMs,
              completionPercentage: event.completionPercentage,
            },
          });
        } catch (error) {
          if (this.isUniqueViolation(error)) continue;
          throw error;
        }

        recorded += 1;
        if (reel && event.event === ReelInteractionType.IMPRESSION) {
          if (!event.feedSessionId) {
            throw new BadRequestException('An impression must include its feed session');
          }
          const delivered = await tx.feedSessionItem.findFirst({
            where: { feedSessionId: event.feedSessionId, reelId: reel.id },
            select: { reelId: true },
          });
          if (!delivered) throw new BadRequestException('The reel was not delivered in this feed session');
          await tx.reelImpression.upsert({
            where: {
              userId_reelId_feedSessionId: {
                userId,
                reelId: reel.id,
                feedSessionId: event.feedSessionId,
              },
            },
            create: { userId, reelId: reel.id, feedSessionId: event.feedSessionId },
            update: {},
          });
        }
        if (reel && this.isWatchEvent(event.event)) {
          await tx.reelWatchHistory.upsert({
            where: { userId_reelId: { userId, reelId: reel.id } },
            create: {
              userId,
              reelId: reel.id,
              watchDurationMs: Math.min(event.watchDurationMs ?? 0, 120_000),
              completionCount: event.event === ReelInteractionType.WATCH_COMPLETE ? 1 : 0,
              replayCount: event.event === ReelInteractionType.REPLAY ? 1 : 0,
            },
            update: {
              lastWatchedAt: new Date(),
              ...(event.watchDurationMs ? { watchDurationMs: { increment: event.watchDurationMs } } : {}),
              ...(event.event === ReelInteractionType.WATCH_COMPLETE ? { completionCount: { increment: 1 } } : {}),
              ...(event.event === ReelInteractionType.REPLAY ? { replayCount: { increment: 1 } } : {}),
            },
          });
        }
        if (reel && event.event === ReelInteractionType.SAVE) {
          await tx.savedReel.upsert({
            where: { userId_reelId: { userId, reelId: reel.id } },
            create: { userId, reelId: reel.id },
            update: { savedAt: new Date() },
          });
        } else if (reel && event.event === ReelInteractionType.UNSAVE) {
          await tx.savedReel.deleteMany({ where: { userId, reelId: reel.id } });
        }

        const countryCode = event.countryCode ?? reel?.countryCode;
        const countryName = event.countryName ?? reel?.countryName;
        const region = event.region ?? reel?.region;
        const category = event.category ?? reel?.category ?? event.searchQuery;
        const durationWeight = Math.min(event.watchDurationMs ?? 0, 30_000) / 10_000 * 0.6;
        const weight = event.event === ReelInteractionType.WATCH_PROGRESS
          ? durationWeight
          : event.event === ReelInteractionType.WATCH_COMPLETE
            ? (interactionWeights[event.event] ?? 0) + durationWeight
            : interactionWeights[event.event] ?? 0;
        if (countryCode) await this.updateInterest(tx, 'country', userId, countryCode, weight, countryName ?? undefined);
        if (region) await this.updateInterest(tx, 'region', userId, region, weight);
        if (category) await this.updateInterest(tx, 'category', userId, category, weight);
    }
    return recorded;
  }

  async listSaved(userId: string) {
    const saved = await this.prisma.savedReel.findMany({
      where: { userId },
      orderBy: { savedAt: 'desc' },
      include: { reel: true },
      take: 100,
    });
    return saved.map(item => ({
      ...this.toReelView(item.reel),
      savedAt: item.savedAt,
    }));
  }

  async removeSaved(userId: string, providerId: string) {
    const saved = await this.prisma.savedReel.findFirst({
      where: { userId, reel: { providerId } },
      select: { reelId: true },
    });
    if (!saved) throw new NotFoundException('Saved reel is unavailable');
    await this.recordEvents(userId, [{
      idempotencyKey: this.newIdempotencyKey(),
      event: ReelInteractionType.UNSAVE,
      providerId,
    }]);
    return { success: true };
  }

  async listHistory(userId: string, cursor?: string) {
    const take = 30;
    const historyCursor = cursor ? this.decodeHistoryCursor(cursor) : null;
    if (historyCursor && historyCursor.userId !== userId) {
      throw new BadRequestException('The watch-history cursor belongs to a different account');
    }
    const history = await this.prisma.reelWatchHistory.findMany({
      where: { userId },
      orderBy: [{ lastWatchedAt: 'desc' }, { reelId: 'asc' }],
      ...(historyCursor ? { cursor: { userId_reelId: historyCursor }, skip: 1 } : {}),
      take: take + 1,
      include: { reel: true },
    });
    const hasMore = history.length > take;
    const rows = history.slice(0, take);
    const last = rows.at(-1);
    return {
      items: rows.map(item => ({
        ...this.toReelView(item.reel),
        lastWatchedAt: item.lastWatchedAt,
        watchDurationMs: item.watchDurationMs,
        completionCount: item.completionCount,
        replayCount: item.replayCount,
      })),
      nextCursor: hasMore && last ? Buffer.from(`${userId}:${last.reelId}`).toString('base64url') : null,
    };
  }

  async clearHistory(userId: string) {
    await this.prisma.$transaction([
      this.prisma.reelWatchHistory.deleteMany({ where: { userId } }),
      this.prisma.reelImpression.deleteMany({ where: { userId } }),
      this.prisma.reelInteraction.deleteMany({
        where: {
          userId,
          event: {
            in: [
              ReelInteractionType.IMPRESSION,
              ReelInteractionType.WATCH_PROGRESS,
              ReelInteractionType.WATCH_COMPLETE,
              ReelInteractionType.REPLAY,
              ReelInteractionType.QUICK_SKIP,
            ],
          },
        },
      }),
      this.prisma.feedSession.deleteMany({ where: { userId } }),
    ]);
    return { success: true };
  }

  async getPreferences(userId: string) {
    const [userPreference, preferences] = await Promise.all([
      this.prisma.userPreference.findUnique({
        where: { userId },
        select: { personalizedRecommendations: true },
      }),
      this.prisma.userTravelPreference.findMany({
        where: { userId },
        orderBy: [{ kind: 'asc' }, { value: 'asc' }],
        select: { kind: true, value: true, weight: true, updatedAt: true },
      }),
    ]);
    return {
      personalizedRecommendations: userPreference?.personalizedRecommendations ?? true,
      preferences,
    };
  }

  async updatePreferences(userId: string, dto: UpdateReelPreferencesDto) {
    const preferences = this.normalizePreferences(dto.preferences ?? []);
    await this.prisma.$transaction(async tx => {
      const current = await tx.userPreference.findUnique({
        where: { userId },
        select: { preferences: true },
      });
      await tx.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          personalizedRecommendations: dto.personalizedRecommendations,
          preferences: current?.preferences ?? {},
        },
        update: { personalizedRecommendations: dto.personalizedRecommendations },
      });
      await tx.userTravelPreference.deleteMany({ where: { userId } });
      if (preferences.length) {
        await tx.userTravelPreference.createMany({
          data: preferences.map(item => ({
            userId,
            kind: item.kind,
            value: item.value,
            weight: item.weight,
          })),
        });
      }
      await tx.feedSession.deleteMany({ where: { userId } });
    });
    return this.getPreferences(userId);
  }

  async resetRecommendations(userId: string) {
    await this.prisma.$transaction([
      this.prisma.userCountryInterest.deleteMany({ where: { userId } }),
      this.prisma.userRegionInterest.deleteMany({ where: { userId } }),
      this.prisma.userCategoryInterest.deleteMany({ where: { userId } }),
      this.prisma.feedSession.deleteMany({ where: { userId } }),
    ]);
    return { success: true };
  }

  private async buildSeed(userId: string, rotation: number): Promise<FeedSeed> {
    const [enabled, countries, regions, categories, preferences, favourites] = await Promise.all([
      this.prisma.userPreference.findUnique({
        where: { userId },
        select: { personalizedRecommendations: true },
      }),
      this.prisma.userCountryInterest.findMany({ where: { userId }, orderBy: { score: 'desc' }, take: 5 }),
      this.prisma.userRegionInterest.findMany({ where: { userId }, orderBy: { score: 'desc' }, take: 5 }),
      this.prisma.userCategoryInterest.findMany({ where: { userId }, orderBy: { score: 'desc' }, take: 5 }),
      this.prisma.userTravelPreference.findMany({ where: { userId }, orderBy: { weight: 'desc' }, take: 30 }),
      this.prisma.favourite.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);

    const isPersonalized = enabled?.personalizedRecommendations ?? true;
    const explicitCountries = preferences.filter(item => item.kind === 'country');
    const favorite = favourites.find(item => Boolean(item.countrySnapshot));
    const favoriteName = favorite ? this.snapshotCountryName(favorite.countrySnapshot) : null;
    const countryProfile = countries.find(item => item.score > 0);
    const regionProfile = regions.find(item => item.score > 0);
    const categoryProfile = categories.find(item => item.score > 0);
    const preferredCategory = preferences.find(item => item.kind === 'category' || item.kind === 'interest');
    const preferredRegion = preferences.find(item => item.kind === 'region');
    const selectedCountry = explicitCountries[rotation % Math.max(explicitCountries.length, 1)];
    const countryValueIsCode = /^[A-Z]{3}$/.test(selectedCountry?.value ?? '');
    const countryName = countryValueIsCode
      ? countryProfile?.countryName ?? favoriteName ?? selectedCountry?.value ?? null
      : selectedCountry?.value ?? countryProfile?.countryName ?? favoriteName;
    const countryCode = selectedCountry?.value.match(/^[A-Z]{3}$/)
      ? selectedCountry.value
      : selectedCountry
        ? null
        : countryProfile?.countryCode ?? favorite?.countryCode ?? null;
    const regionsPool = [preferredRegion?.value, regionProfile?.region].filter((value): value is string => Boolean(value));
    const categoriesPool = [preferredCategory?.value, categoryProfile?.category].filter((value): value is string => Boolean(value));
    const region = regionsPool[rotation % Math.max(regionsPool.length, 1)] ?? null;
    const category = categoriesPool[rotation % Math.max(categoriesPool.length, 1)] ?? null;
    const mixPoint = (rotation * 37 + randomInt(100)) % 100;
    const personalized = !isPersonalized
      ? false
      : mixPoint < this.personalizedWeight;
    const related = isPersonalized && mixPoint < this.personalizedWeight + this.relatedWeight;
    const discovery = mixPoint < this.personalizedWeight + this.relatedWeight + this.discoveryWeight;
    const season = this.seasonalTheme();

    if (personalized && (countryName || countryCode || category)) {
      const searchCountry = countryName ?? countryCode ?? 'travel';
      const searchCategory = category ?? 'culture and nature';
      return {
        query: this.cleanQuery(`${searchCountry} ${searchCategory} travel`),
        reason: 'personalized',
        countryCode,
        countryName,
        region,
        category: searchCategory,
      };
    }
    if (related && (region || category || countryName)) {
      const searchRegion = region ?? 'nearby destinations';
      const searchCategory = category ?? 'local culture';
      return {
        query: this.cleanQuery(`${searchRegion} ${searchCategory} travel`),
        reason: 'related',
        countryCode: null,
        countryName: null,
        region,
        category: searchCategory,
      };
    }

    const topic = discovery
      ? discoveryTopics[(rotation + randomInt(discoveryTopics.length)) % discoveryTopics.length]
      : `${season} ${safeFallbackTopics[(rotation + randomInt(safeFallbackTopics.length)) % safeFallbackTopics.length]}`;
    return {
      query: this.cleanQuery(topic),
      reason: discovery ? 'discovery' : 'exploration',
      countryCode: null,
      countryName: null,
      region: null,
      category: topic,
    };
  }

  private async loadInterests(userId: string): Promise<UserInterestMaps> {
    const cutoff = new Date(Date.now() - RECENTLY_WATCHED_DAYS * 24 * 60 * 60 * 1000);
    const [personalization, countries, regions, categories, preferences, recentHistory, notInterested, saved] = await Promise.all([
      this.prisma.userPreference.findUnique({
        where: { userId },
        select: { personalizedRecommendations: true },
      }),
      this.prisma.userCountryInterest.findMany({ where: { userId } }),
      this.prisma.userRegionInterest.findMany({ where: { userId } }),
      this.prisma.userCategoryInterest.findMany({ where: { userId } }),
      this.prisma.userTravelPreference.findMany({ where: { userId } }),
      this.prisma.reelWatchHistory.findMany({
        where: { userId, lastWatchedAt: { gte: cutoff } },
        select: { reel: { select: { providerId: true } } },
      }),
      this.prisma.reelInteraction.findMany({
        where: { userId, event: ReelInteractionType.NOT_INTERESTED, createdAt: { gte: cutoff } },
        select: { reel: { select: { providerId: true } } },
      }),
      this.prisma.savedReel.findMany({
        where: { userId },
        select: { reel: { select: { providerId: true } } },
      }),
    ]);
    const score = (value: number, last: Date) => value * Math.pow(0.5, (Date.now() - last.getTime()) / (INTEREST_HALF_LIFE_DAYS * 24 * 60 * 60 * 1000));
    const enabled = personalization?.personalizedRecommendations ?? true;
    const countryScores = new Map(countries.map(item => [item.countryCode, score(item.score, item.lastInteractionAt)]));
    const regionScores = new Map(regions.map(item => [item.region.toLowerCase(), score(item.score, item.lastInteractionAt)]));
    const categoryScores = new Map(categories.map(item => [item.category.toLowerCase(), score(item.score, item.lastInteractionAt)]));
    if (enabled) {
      for (const preference of preferences) {
        const weight = preference.weight;
        if (preference.kind === 'country' && /^[A-Z]{3}$/.test(preference.value)) {
          countryScores.set(preference.value, (countryScores.get(preference.value) ?? 0) + weight);
        } else if (preference.kind === 'region') {
          const value = preference.value.toLowerCase();
          regionScores.set(value, (regionScores.get(value) ?? 0) + weight);
        } else if (preference.kind === 'category' || preference.kind === 'interest') {
          const value = preference.value.toLowerCase();
          categoryScores.set(value, (categoryScores.get(value) ?? 0) + weight);
        }
      }
    }
    return {
      countries: countryScores,
      regions: regionScores,
      categories: categoryScores,
      recentlyWatched: new Set(recentHistory.map(item => item.reel.providerId)),
      notInterested: new Set(notInterested.flatMap(item => item.reel ? [item.reel.providerId] : [])),
      saved: new Set(saved.map(item => item.reel.providerId)),
    };
  }

  private rankCandidates(reels: ReelView[], interests: UserInterestMaps, seed: FeedSeed): ReelView[] {
    const score = (reel: ReelView) => {
      const tagText = reel.tags.join(' ').toLowerCase();
      const categoryScore = Array.from(interests.categories.entries())
        .reduce((sum, [name, value]) => sum + (tagText.includes(name) || reel.category.toLowerCase().includes(name) ? value : 0), 0);
      const regionScore = reel.region ? interests.regions.get(reel.region.toLowerCase()) ?? 0 : 0;
      const countryScore = reel.countryCode ? interests.countries.get(reel.countryCode) ?? 0 : 0;
      const savedBoost = interests.saved.has(reel.providerId) ? -1 : 0;
      const ageMs = Math.max(0, Date.now() - reel.discoveredAt.getTime());
      const freshness = Math.exp(-ageMs / (7 * 24 * 60 * 60 * 1000));
      const queryMatch = tagText.includes(seed.category.toLowerCase()) ? 1.25 : 0;
      return countryScore * 2.2 + regionScore * 1.6 + categoryScore * 1.7 + queryMatch + freshness + savedBoost;
    };
    return [...reels].sort((a, b) => score(b) - score(a) || a.providerId.localeCompare(b.providerId));
  }

  private diversify(reels: ReelView[]): ReelView[] {
    const remaining = [...reels];
    const selected: ReelView[] = [];
    let lastCountry: string | null = null;
    let lastCategory: string | null = null;
    while (remaining.length) {
      const index = remaining.findIndex(reel =>
        (!lastCountry || reel.countryCode !== lastCountry) &&
        (!lastCategory || reel.category.toLowerCase() !== lastCategory),
      );
      const [next] = remaining.splice(index < 0 ? 0 : index, 1);
      if (!next) break;
      selected.push(next);
      lastCountry = next.countryCode;
      lastCategory = next.category.toLowerCase();
    }
    return selected;
  }

  private async persistProviderReel(provider: PixabayReel, seed: FeedSeed): Promise<Reel> {
    const providerId = String(provider.id);
    const tagText = provider.tags.join(' ').toLowerCase();
    const aliasMatch = Object.entries(destinationAliases).find(([, destination]) =>
      tagText.includes(destination.name.toLowerCase()) ||
      tagText.includes(destination.name.toLowerCase().replace(' ', '')),
    )?.[1];
    const seedMatch = seed.countryName && tagText.includes(seed.countryName.toLowerCase())
      ? { code: seed.countryCode, name: seed.countryName }
      : null;
    const matchedDestination = seedMatch ?? aliasMatch ?? null;
    const matchedRegion = seed.region && tagText.includes(seed.region.toLowerCase());
    const category = provider.tags.find(tag => tag.toLowerCase() === seed.category.toLowerCase()) ??
      provider.tags[0] ??
      'travel';
    const data = {
      videoUrl: provider.videoUrl,
      thumbnailUrl: provider.thumbnailUrl,
      sourceUrl: provider.sourceUrl,
      creator: provider.creator.slice(0, 200),
      tags: provider.tags.slice(0, 40),
      ...(matchedDestination?.code ? { countryCode: matchedDestination.code, countryName: matchedDestination.name.slice(0, 100) } : {}),
      ...(matchedRegion ? { region: seed.region?.slice(0, 40) } : {}),
      category: category.slice(0, 80),
      durationSeconds: provider.duration,
      width: provider.width,
      height: provider.height,
    };

    const existing = await this.prisma.reel.findUnique({ where: { providerId } });
    if (existing) return this.prisma.reel.update({ where: { providerId }, data });
    const sameVideo = await this.prisma.reel.findUnique({ where: { videoUrl: provider.videoUrl } });
    if (sameVideo) return sameVideo;

    try {
      return await this.prisma.reel.create({
        data: {
          providerId,
          ...data,
        },
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const duplicate = await this.prisma.reel.findFirst({
        where: { OR: [{ providerId }, { videoUrl: provider.videoUrl }] },
      });
      if (duplicate) return duplicate;
      throw error;
    }
  }

  private async updateInterest(
    tx: Prisma.TransactionClient,
    kind: 'country' | 'region' | 'category',
    userId: string,
    value: string,
    adjustment: number,
    countryName?: string,
  ) {
    const normalized = value.trim().slice(0, kind === 'category' ? 80 : kind === 'country' ? 3 : 40);
    if (!normalized) return;
    const countryCode = normalized.toUpperCase();
    const lastInteractionAt = new Date();
    if (kind === 'country') {
      const existing = await tx.userCountryInterest.findUnique({ where: { userId_countryCode: { userId, countryCode } } });
      await tx.userCountryInterest.upsert({
        where: { userId_countryCode: { userId, countryCode } },
        create: { userId, countryCode, countryName: countryName?.slice(0, 100), score: adjustment, lastInteractionAt },
        update: {
          score: this.decayedScore(existing?.score ?? 0, existing?.lastInteractionAt) + adjustment,
          lastInteractionAt,
          ...(countryName ? { countryName: countryName.slice(0, 100) } : {}),
        },
      });
      return;
    }
    if (kind === 'region') {
      const existing = await tx.userRegionInterest.findUnique({ where: { userId_region: { userId, region: normalized } } });
      await tx.userRegionInterest.upsert({
        where: { userId_region: { userId, region: normalized } },
        create: { userId, region: normalized, score: adjustment, lastInteractionAt },
        update: { score: this.decayedScore(existing?.score ?? 0, existing?.lastInteractionAt) + adjustment, lastInteractionAt },
      });
      return;
    }
    const existing = await tx.userCategoryInterest.findUnique({ where: { userId_category: { userId, category: normalized } } });
    await tx.userCategoryInterest.upsert({
      where: { userId_category: { userId, category: normalized } },
      create: { userId, category: normalized, score: adjustment, lastInteractionAt },
      update: { score: this.decayedScore(existing?.score ?? 0, existing?.lastInteractionAt) + adjustment, lastInteractionAt },
    });
  }

  private feedResponse(
    items: ReelView[],
    session: { id: string; hasMore: boolean },
    page: number,
    limit: number,
    hasMore = session.hasMore,
  ) {
    const nextCursor = hasMore && items.length
      ? Buffer.from(`${session.id}:${page + 1}`).toString('base64url')
      : null;
    return { items, nextCursor, hasMore: Boolean(nextCursor), page, limit, sessionId: session.id };
  }

  private toReelView(
    reel: {
      id: string;
      providerId: string;
      videoUrl: string;
      thumbnailUrl: string;
      sourceUrl: string;
      creator: string;
      tags: string[];
      countryCode: string | null;
      countryName: string | null;
      region: string | null;
      category: string;
      durationSeconds: number;
      width: number;
      height: number;
      discoveredAt: Date;
    },
    reason?: FeedReason,
  ): ReelView {
    return {
      ...reel,
      ...(reason ? { recommendationReason: reason } : {}),
    };
  }

  private decodeCursor(value?: string): Cursor | null {
    if (!value) return null;
    try {
      const decoded = Buffer.from(value, 'base64url').toString('utf8');
      const [sessionId, pageText, extra] = decoded.split(':');
      const page = Number(pageText);
      if (extra || !sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId) || !Number.isInteger(page) || page < 1 || page > 500) {
        throw new Error('Invalid reel feed cursor');
      }
      return { sessionId, page };
    } catch {
      throw new BadRequestException('The reel feed cursor is invalid');
    }
  }

  private decodeHistoryCursor(value: string) {
    try {
      const [userId, reelId, extra] = Buffer.from(value, 'base64url').toString('utf8').split(':');
      if (extra || !userId || !reelId || !/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(reelId)) {
        throw new Error('Invalid history cursor');
      }
      return { userId, reelId };
    } catch {
      throw new BadRequestException('The watch-history cursor is invalid');
    }
  }

  private normalizePreferences(preferences: ReelPreferenceDto[]) {
    const unique = new Map<string, ReelPreferenceDto>();
    for (const preference of preferences) {
      const value = preference.value.trim().replace(/\s+/g, ' ');
      if (!value || value.length > 100) throw new BadRequestException('Travel preference value is invalid');
      const key = `${preference.kind}:${value.toLowerCase()}`;
      unique.set(key, { ...preference, value, weight: preference.weight ?? 1 });
    }
    return Array.from(unique.values());
  }

  private snapshotCountryName(snapshot: Prisma.JsonValue): string | null {
    if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) return null;
    const value = snapshot as Record<string, unknown>;
    if (typeof value.name === 'object' && value.name !== null && 'common' in value.name && typeof value.name.common === 'string') {
      return value.name.common.slice(0, 100);
    }
    if (typeof value.name === 'string') return value.name.slice(0, 100);
    return null;
  }

  private seasonalTheme(): string {
    const month = new Date().getUTCMonth();
    if ([11, 0, 1].includes(month)) return 'winter';
    if ([2, 3, 4].includes(month)) return 'spring';
    if ([5, 6, 7].includes(month)) return 'summer';
    return 'autumn';
  }

  private cleanQuery(value: string): string {
    return value.replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }

  private asReason(value: string): FeedReason {
    if (value === 'related' || value === 'discovery' || value === 'exploration') return value;
    return 'personalized';
  }

  private isWatchEvent(event: ReelInteractionType): boolean {
    return watchEvents.has(event);
  }

  private decayedScore(score: number, lastInteractionAt?: Date) {
    if (!lastInteractionAt) return score;
    return score * Math.pow(0.5, (Date.now() - lastInteractionAt.getTime()) / (INTEREST_HALF_LIFE_DAYS * 24 * 60 * 60 * 1000));
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }

  private newIdempotencyKey(): string {
    return randomUUID();
  }

  private readWeight(key: string, defaultValue: number) {
    const value = Number(this.config.get<string>(key, String(defaultValue)));
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      throw new Error(`${key} must be an integer between 0 and 100`);
    }
    return value;
  }
}
