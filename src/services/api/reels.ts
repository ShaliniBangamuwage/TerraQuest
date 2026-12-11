import { API_BASE_URL, ApiResponseError, authenticatedJson } from './backendApi';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ReelInteractionKind =
  | 'IMPRESSION'
  | 'WATCH_PROGRESS'
  | 'WATCH_COMPLETE'
  | 'REPLAY'
  | 'LIKE'
  | 'UNLIKE'
  | 'SAVE'
  | 'UNSAVE'
  | 'SHARE'
  | 'QUICK_SKIP'
  | 'NOT_INTERESTED'
  | 'COUNTRY_SEARCH'
  | 'COUNTRY_DETAIL'
  | 'FAVOURITE_COUNTRY'
  | 'ATLAS_REGION';

export type PersonalizedReel = {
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
  discoveredAt: string;
  feedSessionId?: string;
  isClientFallback?: boolean;
  recommendationReason?: 'personalized' | 'related' | 'discovery' | 'exploration';
  isSaved?: boolean;
};

export type ReelFeedResponse = {
  items: PersonalizedReel[];
  nextCursor: string | null;
  hasMore: boolean;
  page: number;
  limit: number;
  sessionId: string;
};

export type ReelEvent = {
  idempotencyKey: string;
  event: ReelInteractionKind;
  providerId?: string;
  countryCode?: string;
  countryName?: string;
  region?: string;
  category?: string;
  searchQuery?: string;
  watchDurationMs?: number;
  completionPercentage?: number;
  feedSessionId?: string;
};

export type ReelPreference = {
  kind: 'category' | 'region' | 'country' | 'interest';
  value: string;
  weight?: number;
};

export type ReelPreferencesResponse = {
  personalizedRecommendations: boolean;
  preferences: ReelPreference[];
};

export type ReelHistoryResponse = {
  items: (PersonalizedReel & {
    lastWatchedAt: string;
    watchDurationMs: number;
    completionCount: number;
    replayCount: number;
  })[];
  nextCursor: string | null;
};
const OFFLINE_QUEUE_PREFIX = 'terraquest.reels.offline-events.v1.';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_EVENTS = new Set<ReelInteractionKind>([
  'IMPRESSION','WATCH_PROGRESS','WATCH_COMPLETE','REPLAY','LIKE','UNLIKE','SAVE','UNSAVE','SHARE',
  'QUICK_SKIP','NOT_INTERESTED','COUNTRY_SEARCH','COUNTRY_DETAIL','FAVOURITE_COUNTRY','ATLAS_REGION',
]);

export function createReelIdempotencyKey(): string {
  const randomPart = () => Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0');
  return `${randomPart()}-${randomPart().slice(0, 4)}-4${randomPart().slice(1, 4)}-a${randomPart().slice(1, 4)}-${randomPart()}${randomPart().slice(0, 4)}`;
}

export function normalizeQueuedReelEventKeys(events: ReelEvent[]): ReelEvent[] {
  const seen = new Set<string>();
  return events.flatMap(event => {
    if (!event || !VALID_EVENTS.has(event.event)) return [];
    if ('providerId' in event && typeof event.providerId === 'number') {
      event = { ...event, providerId: String(event.providerId) };
    }
    const watchDurationMs = typeof event.watchDurationMs === 'number'
      ? Math.max(0, Math.min(120_000, Math.round(event.watchDurationMs)))
      : undefined;
    const completionPercentage = typeof event.completionPercentage === 'number'
      ? Math.max(0, Math.min(100, event.completionPercentage))
      : undefined;
    const countryName = typeof event.countryName === 'string'
      ? event.countryName.trim().slice(0, 100)
      : undefined;
    const region = typeof event.region === 'string'
      ? event.region.trim().slice(0, 40)
      : undefined;
    const category = typeof event.category === 'string'
      ? event.category.trim().slice(0, 80)
      : undefined;
    const searchQuery = typeof event.searchQuery === 'string'
      ? event.searchQuery.trim().slice(0, 80)
      : undefined;
    const providerId = typeof event.providerId === 'string' && /^\d{1,20}$/.test(event.providerId)
      ? event.providerId
      : undefined;
    const countryCode = typeof event.countryCode === 'string' && /^[A-Z]{3}$/.test(event.countryCode)
      ? event.countryCode
      : undefined;
    const feedSessionId = typeof event.feedSessionId === 'string' && UUID_PATTERN.test(event.feedSessionId)
      ? event.feedSessionId
      : undefined;
    const idempotencyKey = typeof event.idempotencyKey === 'string' && UUID_PATTERN.test(event.idempotencyKey)
      ? event.idempotencyKey
      : createReelIdempotencyKey();
    if (seen.has(idempotencyKey)) return [];
    seen.add(idempotencyKey);
    if (
      idempotencyKey === event.idempotencyKey &&
      (providerId || !event.providerId) &&
      (countryCode || !event.countryCode) &&
      (feedSessionId || !event.feedSessionId) &&
      watchDurationMs === event.watchDurationMs &&
      completionPercentage === event.completionPercentage &&
      countryName === event.countryName &&
      region === event.region &&
      category === event.category &&
      searchQuery === event.searchQuery
    ) {
      return [event];
    }
    const cleaned: ReelEvent = { ...event, idempotencyKey };
    if (providerId) cleaned.providerId = providerId;
    else delete cleaned.providerId;
    if (countryCode) cleaned.countryCode = countryCode;
    else delete cleaned.countryCode;
    if (feedSessionId) cleaned.feedSessionId = feedSessionId;
    else delete cleaned.feedSessionId;
    if (watchDurationMs !== undefined) cleaned.watchDurationMs = watchDurationMs;
    else delete cleaned.watchDurationMs;
    if (completionPercentage !== undefined) cleaned.completionPercentage = completionPercentage;
    else delete cleaned.completionPercentage;
    if (countryName) cleaned.countryName = countryName;
    else delete cleaned.countryName;
    if (region) cleaned.region = region;
    else delete cleaned.region;
    if (category) cleaned.category = category;
    else delete cleaned.category;
    if (searchQuery) cleaned.searchQuery = searchQuery;
    else delete cleaned.searchQuery;
    return [cleaned];
  });
}

export async function trackTravelInterest(
  userId: string,
  event: Extract<ReelInteractionKind, 'COUNTRY_SEARCH' | 'COUNTRY_DETAIL' | 'FAVOURITE_COUNTRY' | 'ATLAS_REGION'>,
  context: Pick<ReelEvent, 'countryCode' | 'countryName' | 'region' | 'category' | 'searchQuery'>,
): Promise<void> {
  await recordOrQueueReelEvents(userId, [{
    idempotencyKey: createReelIdempotencyKey(),
    event,
    ...context,
  }]);
}

function resolveMediaUrl(value: string): string {
  if (!value.startsWith('/')) return value;
  return `${new URL(API_BASE_URL).origin}${value}`;
}

function normalizeFeed(feed: ReelFeedResponse): ReelFeedResponse {
  return {
    ...feed,
    items: feed.items.map(item => ({
      ...item,
      feedSessionId: feed.sessionId,
      thumbnailUrl: resolveMediaUrl(item.thumbnailUrl),
    })),
  };
}

export async function fetchPersonalizedReels(cursor?: string | null): Promise<ReelFeedResponse> {
  const query = new URLSearchParams({ limit: '12' });
  if (cursor) query.set('cursor', cursor);
  const response = await authenticatedJson<ReelFeedResponse>(`/reels/feed?${query.toString()}`);
  return normalizeFeed(response);
}

export async function refreshPersonalizedReels(): Promise<ReelFeedResponse> {
  const response = await authenticatedJson<ReelFeedResponse>('/reels/feed/refresh', {
    method: 'POST',
    body: JSON.stringify({ limit: 12 }),
  });
  return normalizeFeed(response);
}

export function recordReelEvents(events: ReelEvent[], sync = false): Promise<{ accepted: number; received: number }> {
  return authenticatedJson(`/reels/interactions${sync ? '/sync' : ''}`, {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

export async function recordOrQueueReelEvents(
  userId: string,
  events: ReelEvent[],
  forceQueue = false,
): Promise<{ queued: boolean; connectionLost: boolean }> {
  const queueKey = `${OFFLINE_QUEUE_PREFIX}${userId}`;
  if (!forceQueue) {
    try {
      await recordReelEvents(events);
      return { queued: false, connectionLost: false };
    } catch (error) {
      if (!(error instanceof TypeError) && !(error instanceof ApiResponseError && error.status >= 500)) throw error;
      const connectionLost = error instanceof TypeError;
      await queueReelEvents(queueKey, events);
      return { queued: true, connectionLost };
    }
  }
  await queueReelEvents(queueKey, events);
  return { queued: true, connectionLost: true };
}

async function queueReelEvents(queueKey: string, events: ReelEvent[]): Promise<void> {
  const serialized = await AsyncStorage.getItem(queueKey);
  const pending: unknown = serialized ? JSON.parse(serialized) : [];
  const current = Array.isArray(pending)
    ? pending.filter((event): event is ReelEvent =>
      typeof event === 'object' && event !== null && 'idempotencyKey' in event)
    : [];
  await AsyncStorage.setItem(queueKey, JSON.stringify([...current, ...events].slice(-300)));
}

export async function syncQueuedReelEvents(userId: string): Promise<void> {
  const queueKey = `${OFFLINE_QUEUE_PREFIX}${userId}`;
  const serialized = await AsyncStorage.getItem(queueKey);
  if (!serialized) return;
  const pending: unknown = JSON.parse(serialized);
  if (!Array.isArray(pending) || pending.length === 0) return;
  const events = pending.filter((event): event is ReelEvent =>
    typeof event === 'object' && event !== null && 'idempotencyKey' in event && 'event' in event);
  if (!events.length) return;
  const normalizedEvents = normalizeQueuedReelEventKeys(events);
  if (normalizedEvents.some((event, index) => event.idempotencyKey !== events[index]?.idempotencyKey)) {
    await AsyncStorage.setItem(queueKey, JSON.stringify(normalizedEvents));
  }
  try {
    await recordReelEvents(normalizedEvents, true);
    await AsyncStorage.removeItem(queueKey);
  } catch (error) {
    if (error instanceof ApiResponseError && error.status === 400) {
      await AsyncStorage.removeItem(queueKey);
      return;
    }
    throw error;
  }
}

export function fetchSavedReels(): Promise<PersonalizedReel[]> {
  return authenticatedJson<PersonalizedReel[]>('/reels/saved').then(items =>
    items.map(item => ({ ...item, thumbnailUrl: resolveMediaUrl(item.thumbnailUrl) })),
  );
}

export function removeSavedReel(providerId: string): Promise<{ success: boolean }> {
  return authenticatedJson(`/reels/saved/${encodeURIComponent(providerId)}`, { method: 'DELETE' });
}

export function fetchReelHistory(cursor?: string | null): Promise<ReelHistoryResponse> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return authenticatedJson<ReelHistoryResponse>(`/reels/history${query}`).then(response => ({
    ...response,
    items: response.items.map(item => ({ ...item, thumbnailUrl: resolveMediaUrl(item.thumbnailUrl) })),
  }));
}

export function clearReelHistory(): Promise<{ success: boolean }> {
  return authenticatedJson('/reels/history', { method: 'DELETE' });
}

export function fetchReelPreferences(): Promise<ReelPreferencesResponse> {
  return authenticatedJson('/reels/preferences');
}

export function saveReelPreferences(value: ReelPreferencesResponse): Promise<ReelPreferencesResponse> {
  return authenticatedJson('/reels/preferences', {
    method: 'PUT',
    body: JSON.stringify(value),
  });
}

export function resetReelRecommendations(): Promise<{ success: boolean }> {
  return authenticatedJson('/reels/recommendations/reset', {
    method: 'POST',
    body: '{}',
  });
}
