import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

type PhotoHit = {
  id: number;
  pageURL: string;
  tags: string;
  user: string;
  webformatURL: string;
  webformatWidth: number;
  webformatHeight: number;
};

type VideoRendition = { url: string; width: number; height: number; thumbnail: string };
export type PixabayVideoQuality = 'high' | 'standard' | 'low';
type VideoHit = {
  id: number;
  pageURL: string;
  tags: string;
  user: string;
  duration: number;
  videos: Partial<Record<'large' | 'medium' | 'small' | 'tiny', VideoRendition>>;
};

type SearchResponse<T> = { hits?: T[] };
type CachedPayload = { expiresAt: number; data: unknown };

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

@Injectable()
export class PixabayMediaService {
  private readonly cacheDirectory: string;
  private readonly apiKey: string | undefined;
  private readonly providerRequests: number[] = [];
  private readonly inFlightSearches = new Map<string, Promise<unknown>>();
  private providerRetryAfterUntil = 0;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('PIXABAY_API_KEY');
    const configuredDirectory = config.get<string>('PIXABAY_CACHE_DIR');
    this.cacheDirectory = configuredDirectory
      ? resolve(configuredDirectory)
      : resolve(__dirname, '../../.cache/pixabay');
  }

  async searchPhotos(query: string, perPageValue?: string): Promise<PixabayPhoto[]> {
    const normalizedQuery = this.validateQuery(query);
    const perPage = this.parsePerPage(perPageValue, 12);
    const cacheKey = `photos:${normalizedQuery}:${perPage}`;
    const hits = await this.cachedSearch<PhotoHit>(cacheKey, () =>
      this.fetchPixabay<PhotoHit>('/api/', {
        q: normalizedQuery,
        image_type: 'photo',
        orientation: 'horizontal',
        category: 'travel',
        safesearch: 'true',
        order: 'popular',
        per_page: String(perPage),
      }),
    );
    await Promise.all(hits.map(hit => this.persistPhotoSource(hit)));
    return hits.map(hit => ({
      id: hit.id,
      url: `/api/media/photos/${hit.id}/asset`,
      thumbnailUrl: `/api/media/photos/${hit.id}/asset`,
      width: hit.webformatWidth,
      height: hit.webformatHeight,
      tags: this.parseTags(hit.tags),
      creator: hit.user,
      sourceUrl: hit.pageURL,
      source: 'Pixabay',
    }));
  }

  async searchReels(
    query: string,
    perPageValue?: string,
    pageValue?: string,
    qualityValue: PixabayVideoQuality = 'high',
  ): Promise<PixabayReel[]> {
    const normalizedQuery = this.validateQuery(query);
    const perPage = this.parsePerPage(perPageValue, 12);
    const page = this.parsePage(pageValue);
    const quality = this.parseVideoQuality(qualityValue);
    const cacheKey = `videos:${normalizedQuery}:${perPage}:${page}`;
    const hits = await this.cachedSearch<VideoHit>(cacheKey, () =>
      this.fetchPixabay<VideoHit>('/api/videos/', {
        q: normalizedQuery,
        category: 'travel',
        safesearch: 'true',
        order: 'latest',
        per_page: String(perPage),
        page: String(page),
      }),
    );
    const relevantHits = hits.filter(hit => this.videoRendition(hit, quality) && this.isTravelRelated(hit.tags));
    const selectedHits = relevantHits.length
      ? relevantHits
      : (await this.cachedSearch<VideoHit>(`videos:travel:${perPage}:${page}`, () =>
        this.fetchPixabay<VideoHit>('/api/videos/', {
          q: 'travel',
          category: 'travel',
          safesearch: 'true',
          order: 'latest',
          per_page: String(perPage),
          page: String(page),
        }),
      )).filter(hit => this.videoRendition(hit, quality) && this.isTravelRelated(hit.tags));
    await Promise.all(selectedHits.map(hit => this.persistVideoSource(hit)));

    return selectedHits.flatMap(hit => {
      const rendition = this.videoRendition(hit, quality);
      if (!rendition || !this.isPixabayUrl(rendition.url)) return [];
      return [{
        id: hit.id,
        videoUrl: rendition.url,
        thumbnailUrl: `/api/media/reels/${hit.id}/thumbnail`,
        width: rendition.width,
        height: rendition.height,
        duration: hit.duration,
        tags: this.parseTags(hit.tags),
        creator: hit.user,
        sourceUrl: hit.pageURL,
        source: 'Pixabay' as const,
      }];
    });
  }

  async getHostedReelThumbnail(idValue: string): Promise<{ contentType: string; body: Buffer }> {
    const id = this.parseId(idValue);
    let hit: VideoHit;
    try {
      hit = JSON.parse(await readFile(this.videoMetadataPath(id), 'utf8')) as VideoHit;
    } catch (error) {
      if (this.isMissingFile(error)) throw new NotFoundException('Video thumbnail is not available');
      throw error;
    }
    const rendition = this.videoRendition(hit);
    if (!rendition || !this.isPixabayUrl(rendition.thumbnail)) {
      throw new ServiceUnavailableException('The video thumbnail source is unavailable');
    }
    for (const [contentType, extension] of Object.entries(IMAGE_TYPES)) {
      try {
        return {
          contentType,
          body: await readFile(resolve(this.cacheDirectory, `reel-${id}.${extension}`)),
        };
      } catch (error) {
        if (!this.isMissingFile(error)) throw error;
      }
    }
    let response: Response;
    try {
      response = await fetch(rendition.thumbnail, { signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new ServiceUnavailableException('The video thumbnail source is unavailable');
    }
    if (!response.ok || !this.isPixabayUrl(response.url)) {
      throw new ServiceUnavailableException('The video thumbnail source is unavailable');
    }
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const extension = IMAGE_TYPES[contentType];
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (!extension || contentLength > MAX_IMAGE_BYTES) {
      throw new ServiceUnavailableException('The video thumbnail has an unsupported format');
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > MAX_IMAGE_BYTES) {
      throw new ServiceUnavailableException('The video thumbnail is too large');
    }
    await mkdir(this.cacheDirectory, { recursive: true });
    await writeFile(resolve(this.cacheDirectory, `reel-${id}.${extension}`), body);
    return { contentType, body };
  }

  async getReelSource(
    idValue: string,
    qualityValue: PixabayVideoQuality = 'low',
  ): Promise<{ id: number; videoUrl: string; width: number; height: number }> {
    const id = this.parseId(idValue);
    const quality = this.parseVideoQuality(qualityValue);
    let hit: VideoHit;
    try {
      hit = JSON.parse(await readFile(this.videoMetadataPath(id), 'utf8')) as VideoHit;
    } catch (error) {
      if (this.isMissingFile(error)) throw new NotFoundException('The video source is not available');
      throw error;
    }
    const rendition = this.videoRendition(hit, quality);
    if (!rendition || !this.isPixabayUrl(rendition.url)) {
      throw new ServiceUnavailableException('The requested video quality is unavailable');
    }
    return { id, videoUrl: rendition.url, width: rendition.width, height: rendition.height };
  }

  async getHostedPhoto(idValue: string): Promise<{ contentType: string; body: Buffer }> {
    const id = this.parseId(idValue);
    const metadataPath = this.photoMetadataPath(id);
    let hit: PhotoHit;
    try {
      hit = JSON.parse(await readFile(metadataPath, 'utf8')) as PhotoHit;
    } catch (error) {
      if (this.isMissingFile(error)) throw new NotFoundException('Photo is not available in the media catalogue');
      throw error;
    }

    for (const [contentType, extension] of Object.entries(IMAGE_TYPES)) {
      try {
        const body = await readFile(resolve(this.cacheDirectory, `photo-${id}.${extension}`));
        return { contentType, body };
      } catch (error) {
        if (!this.isMissingFile(error)) throw error;
      }
    }

    if (!this.isPixabayUrl(hit.webformatURL)) {
      throw new ServiceUnavailableException('The photo source is temporarily unavailable');
    }
    let response: Response;
    try {
      response = await fetch(hit.webformatURL, { signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new ServiceUnavailableException('The photo source is temporarily unavailable');
    }
    if (!response.ok || !this.isPixabayUrl(response.url)) {
      throw new ServiceUnavailableException('The photo source is temporarily unavailable');
    }
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const extension = IMAGE_TYPES[contentType];
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (!extension || contentLength > MAX_IMAGE_BYTES) {
      throw new ServiceUnavailableException('The photo source returned an unsupported image');
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > MAX_IMAGE_BYTES) {
      throw new ServiceUnavailableException('The photo source returned an oversized image');
    }
    await mkdir(this.cacheDirectory, { recursive: true });
    await writeFile(resolve(this.cacheDirectory, `photo-${id}.${extension}`), body);
    return { contentType, body };
  }

  private async cachedSearch<T>(key: string, load: () => Promise<T[]>): Promise<T[]> {
    const cachePath = this.searchCachePath(key);
    try {
      const cached = JSON.parse(await readFile(cachePath, 'utf8')) as CachedPayload;
      if (cached.expiresAt > Date.now() && Array.isArray(cached.data)) return cached.data as T[];
    } catch (error) {
      if (!this.isMissingFile(error) && !(error instanceof SyntaxError)) throw error;
    }

    const data = await load();
    await mkdir(this.cacheDirectory, { recursive: true });
    await writeFile(cachePath, JSON.stringify({ expiresAt: Date.now() + DAY, data } satisfies CachedPayload));
    return data;
  }

  private async fetchPixabay<T>(endpoint: string, parameters: Record<string, string>): Promise<T[]> {
    const apiKey = this.apiKey;
    if (!apiKey) throw new ServiceUnavailableException('Pixabay media is not configured on the server');
    const key = `${endpoint}:${JSON.stringify(parameters)}`;
    const existing = this.inFlightSearches.get(key) as Promise<T[]> | undefined;
    if (existing) return existing;
    if (this.providerRetryAfterUntil > Date.now()) {
      throw new HttpException('Pixabay search is temporarily rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }
    const task = this.fetchPixabayOnce<T>(apiKey, endpoint, parameters);
    this.inFlightSearches.set(key, task);
    try {
      return await task;
    } finally {
      if (this.inFlightSearches.get(key) === task) this.inFlightSearches.delete(key);
    }
  }

  private async fetchPixabayOnce<T>(apiKey: string, endpoint: string, parameters: Record<string, string>): Promise<T[]> {
    const now = Date.now();
    while (this.providerRequests.length > 0 && this.providerRequests[0] <= now - 60_000) {
      this.providerRequests.shift();
    }
    if (this.providerRequests.length >= 70) {
      throw new HttpException('Pixabay search is temporarily rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.providerRequests.push(now);

    const url = new URL(endpoint, 'https://pixabay.com');
    url.search = new URLSearchParams({ key: apiKey, ...parameters }).toString();
    let response: Response;
    try {
      response = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new ServiceUnavailableException('Pixabay media could not be reached');
    }
    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      const retryAfter = response.headers.get('retry-after');
      const seconds = retryAfter ? Number(retryAfter) : 60;
      this.providerRetryAfterUntil = Date.now() + (Number.isFinite(seconds) ? Math.max(1, seconds) : 60) * 1000;
      throw new HttpException('Pixabay search is temporarily rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!response.ok) throw new ServiceUnavailableException('Pixabay media search failed');
    const payload = await response.json() as SearchResponse<T>;
    return Array.isArray(payload.hits) ? payload.hits : [];
  }

  private async persistPhotoSource(hit: PhotoHit): Promise<void> {
    if (!Number.isInteger(hit.id) || !this.isPixabayUrl(hit.webformatURL)) return;
    await mkdir(this.cacheDirectory, { recursive: true });
    await writeFile(this.photoMetadataPath(hit.id), JSON.stringify(hit));
  }

  private async persistVideoSource(hit: VideoHit): Promise<void> {
    if (!Number.isInteger(hit.id) || !this.videoRendition(hit)) return;
    await mkdir(this.cacheDirectory, { recursive: true });
    await writeFile(this.videoMetadataPath(hit.id), JSON.stringify(hit));
  }

  private videoRendition(hit: VideoHit, quality: PixabayVideoQuality = 'high'): VideoRendition | null {
    const preferredRenditions = quality === 'low'
      ? [hit.videos?.small, hit.videos?.tiny, hit.videos?.medium, hit.videos?.large]
      : quality === 'standard'
        ? [hit.videos?.medium, hit.videos?.small, hit.videos?.large, hit.videos?.tiny]
        : [hit.videos?.large, hit.videos?.medium, hit.videos?.small, hit.videos?.tiny];
    const renditions = preferredRenditions
      .filter((rendition): rendition is VideoRendition =>
        Boolean(
          rendition &&
          Number.isFinite(rendition.width) &&
          Number.isFinite(rendition.height) &&
          rendition.width > 0 &&
          rendition.height > 0 &&
          this.isPixabayUrl(rendition.url) &&
          this.isPixabayUrl(rendition.thumbnail),
        ),
      );
    return renditions.find(rendition => rendition.height >= rendition.width) ?? renditions[0] ?? null;
  }

  private parseVideoQuality(value: PixabayVideoQuality): PixabayVideoQuality {
    if (value !== 'high' && value !== 'standard' && value !== 'low') {
      throw new BadRequestException('quality must be high, standard, or low');
    }
    return value;
  }

  private isTravelRelated(tags: string): boolean {
    const normalized = tags.toLowerCase();
    if (/\b(space|galaxy|universe|astronaut|rocket|moon)\b/.test(normalized)) return false;
    return /\b(tourism|tourist|beach|coast|island|mountains?|village|architecture|food|market|national park|waterfall|road|train|hotel|historic|culture|desert|landmark|country|resort|tropical|ocean|sea|cliff|scenic|hiking|trail|city|cityscape|street|temple|castle|monument|destination|sightseeing|road trip|backpacking|vacation)\b/.test(normalized);
  }

  private validateQuery(query: string): string {
    if (typeof query !== 'string') throw new BadRequestException('A media search query is required');
    const normalized = query.trim().replace(/\s+/g, ' ');
    if (!normalized || normalized.length > 100 || /[\u0000-\u001f]/.test(normalized)) {
      throw new BadRequestException('The media search query must be between 1 and 100 characters');
    }
    return normalized;
  }

  private parsePerPage(value: string | undefined, fallback: number): number {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 3 || parsed > 30) {
      throw new BadRequestException('perPage must be an integer between 3 and 30');
    }
    return parsed;
  }

  private parsePage(value: string | undefined): number {
    if (value === undefined) return 1;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
      throw new BadRequestException('page must be an integer between 1 and 500');
    }
    return parsed;
  }

  private parseId(value: string): number {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('Media id is invalid');
    return id;
  }

  private parseTags(tags: string): string[] {
    return typeof tags === 'string' ? tags.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 12) : [];
  }

  private isPixabayUrl(value: string): boolean {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' &&
        (url.hostname === 'pixabay.com' || url.hostname.endsWith('.pixabay.com'));
    } catch {
      return false;
    }
  }

  private searchCachePath(key: string): string {
    const hash = createHash('sha256').update(key).digest('hex');
    return resolve(this.cacheDirectory, `search-${hash}.json`);
  }

  private photoMetadataPath(id: number): string {
    return resolve(this.cacheDirectory, `photo-${id}.json`);
  }

  private videoMetadataPath(id: number): string {
    return resolve(this.cacheDirectory, `reel-${id}.json`);
  }

  private isMissingFile(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
  }
}
