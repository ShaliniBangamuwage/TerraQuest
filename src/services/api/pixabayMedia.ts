import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './backendApi';

const CACHE_DURATION = 24 * 60 * 60 * 1000;
const CACHE_PREFIX = 'terraquest.pixabay.v1.';
const activePhotoRequests = new Map<string, Promise<PixabayPhoto[]>>();
const photoRequestCooldown = new Map<string, number>();
const MAX_ACTIVE_PHOTO_REQUESTS = 3;
let activePhotoRequestCount = 0;

export type PixabayPhoto = {
  id: number;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  tags: string[];
  creator: string;
  sourceUrl: string;
  source: 'Pixabay';
};

export type PixabayReel = {
  id: number;
  videoUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  duration: number;
  tags: string[];
  creator: string;
  sourceUrl: string;
  source: 'Pixabay';
};

type CachedResults<T> = { expiresAt: number; items: T[] };
export type PixabayVideoQuality = 'high' | 'standard' | 'low';
export type PixabayReelSource = { id: number; videoUrl: string; width: number; height: number };

function resolveApiAsset(path: string): string {
  const apiRoot = new URL(API_BASE_URL);
  return `${apiRoot.origin}${path}`;
}

function isPhotoList(value: unknown): value is PixabayPhoto[] {
  return Array.isArray(value) && value.every(item =>
    typeof item === 'object' && item !== null &&
    'id' in item && typeof item.id === 'number' &&
    'url' in item && typeof item.url === 'string' &&
    'creator' in item && typeof item.creator === 'string' &&
    'sourceUrl' in item && typeof item.sourceUrl === 'string',
  );
}

function isReelList(value: unknown): value is PixabayReel[] {
  return Array.isArray(value) && value.every(item =>
    typeof item === 'object' && item !== null &&
    'id' in item && typeof item.id === 'number' &&
    'videoUrl' in item && typeof item.videoUrl === 'string' &&
    'creator' in item && typeof item.creator === 'string' &&
    'sourceUrl' in item && typeof item.sourceUrl === 'string',
  );
}

async function fetchMedia<T>(
  path: string,
  query: string,
  perPage: number,
  validate: (value: unknown) => value is T[],
  page = 1,
  quality?: PixabayVideoQuality,
): Promise<T[]> {
  const cacheKey = `${CACHE_PREFIX}${path}:${query.toLowerCase()}:${perPage}:${page}:${quality ?? ''}`;
  const cacheLocally = path !== 'reels';
  let cachedText: string | null = null;
  if (cacheLocally) {
    try {
      cachedText = await AsyncStorage.getItem(cacheKey);
    } catch {
      cachedText = null;
    }
  }
  let stale: T[] | null = null;
  if (cachedText) {
    try {
      const cached: unknown = JSON.parse(cachedText);
      if (
        typeof cached === 'object' && cached !== null &&
        'expiresAt' in cached && typeof cached.expiresAt === 'number' &&
        'items' in cached && validate(cached.items)
      ) {
        stale = cached.items;
        if (cached.expiresAt > Date.now()) return stale;
      }
    } catch {
      stale = null;
    }
  }

  const url = new URL(`${API_BASE_URL}/media/${path}`);
  url.searchParams.set('query', query);
  url.searchParams.set('perPage', String(perPage));
  if (path === 'reels') {
    url.searchParams.set('page', String(page));
    if (quality) url.searchParams.set('quality', quality);
  }
  try {
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Media request failed (${response.status})`);
    const payload: unknown = await response.json();
    if (!validate(payload)) throw new Error('Media service returned an invalid response');
    const items = payload.map(item => {
      const media = item as T & { url?: string; thumbnailUrl?: string };
      return {
        ...media,
        ...(media.url ? { url: resolveApiAsset(media.url) } : {}),
        ...(media.thumbnailUrl?.startsWith('/api/')
          ? { thumbnailUrl: resolveApiAsset(media.thumbnailUrl) }
          : {}),
      };
    });
    if (cacheLocally) {
      await AsyncStorage.setItem(cacheKey, JSON.stringify({
        expiresAt: Date.now() + CACHE_DURATION,
        items,
      } satisfies CachedResults<T>));
    }
    return items;
  } catch (error) {
    if (stale) return stale;
    throw error;
  }
}

export function getPixabayPhotos(query: string, perPage = 6): Promise<PixabayPhoto[]> {
  const key = `${query.toLowerCase().trim()}:${perPage}`;
  const cooldownUntil = photoRequestCooldown.get(key) ?? 0;
  if (cooldownUntil > Date.now()) return Promise.resolve([]);
  const existing = activePhotoRequests.get(key);
  if (existing) return existing;
  const task = (async () => {
    while (activePhotoRequestCount >= MAX_ACTIVE_PHOTO_REQUESTS) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    activePhotoRequestCount += 1;
    try {
      return await fetchMedia('photos', query, perPage, isPhotoList);
    } catch (error) {
      if (error instanceof Error && /429|rate|temporarily/.test(error.message)) {
        photoRequestCooldown.set(key, Date.now() + 60_000);
      }
      throw error;
    } finally {
      activePhotoRequestCount = Math.max(0, activePhotoRequestCount - 1);
    }
  })();
  activePhotoRequests.set(key, task);
  void task.then(
    () => { if (activePhotoRequests.get(key) === task) activePhotoRequests.delete(key); },
    () => { if (activePhotoRequests.get(key) === task) activePhotoRequests.delete(key); },
  );
  return task;
}

export function getPixabayReels(
  query = 'island waterfall',
  perPage = 20,
  page = 1,
  quality: PixabayVideoQuality = 'high',
): Promise<PixabayReel[]> {
  return fetchMedia('reels', query, perPage, isReelList, page, quality);
}

export async function getPixabayReelSource(
  id: string,
  quality: PixabayVideoQuality = 'low',
): Promise<PixabayReelSource> {
  const url = new URL(`${API_BASE_URL}/media/reels/${encodeURIComponent(id)}/source`);
  url.searchParams.set('quality', quality);
  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Lower-bandwidth video request failed (${response.status})`);
  const payload: unknown = await response.json();
  if (
    typeof payload !== 'object' || payload === null ||
    !('id' in payload) || payload.id !== Number(id) ||
    !('videoUrl' in payload) || typeof payload.videoUrl !== 'string' ||
    !payload.videoUrl.startsWith('https://') ||
    !('width' in payload) || typeof payload.width !== 'number' ||
    !('height' in payload) || typeof payload.height !== 'number'
  ) {
    throw new Error('Media service returned an invalid lower-bandwidth source');
  }
  const sourceUrl = new URL(payload.videoUrl);
  if (
    sourceUrl.protocol !== 'https:' ||
    (sourceUrl.hostname !== 'pixabay.com' && !sourceUrl.hostname.endsWith('.pixabay.com'))
  ) {
    throw new Error('Media service returned an untrusted video source');
  }
  return {
    id: payload.id,
    videoUrl: payload.videoUrl,
    width: payload.width,
    height: payload.height,
  };
}
