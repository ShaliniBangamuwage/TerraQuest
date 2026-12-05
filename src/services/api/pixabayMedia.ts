import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './backendApi';

const CACHE_DURATION = 24 * 60 * 60 * 1000;
const CACHE_PREFIX = 'terraquest.pixabay.v1.';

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
): Promise<T[]> {
  const cacheKey = `${CACHE_PREFIX}${path}:${query.toLowerCase()}:${perPage}:${page}`;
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
  if (path === 'reels') url.searchParams.set('page', String(page));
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
  return fetchMedia('photos', query, perPage, isPhotoList);
}

export function getPixabayReels(query = 'island waterfall', perPage = 20, page = 1): Promise<PixabayReel[]> {
  return fetchMedia('reels', query, perPage, isReelList, page);
}
