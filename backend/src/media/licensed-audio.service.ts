import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const CC0_LICENSE_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
const CACHE_DURATION = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const MAX_REQUESTS_PER_MINUTE = 30;

type FreesoundResult = {
  name?: unknown;
  username?: unknown;
  url?: unknown;
  license?: unknown;
  duration?: unknown;
  previews?: unknown;
};

type FreesoundResponse = { results?: unknown };
type CachedResults = { expiresAt: number; items: LicensedSoundtrack[] };

export type LicensedSoundtrack = {
  id: number;
  name: string;
  creator: string;
  previewUrl: string;
  sourceUrl: string;
  licenseUrl: string;
  durationSeconds: number;
};

@Injectable()
export class LicensedAudioService {
  private readonly apiKey: string | undefined;
  private readonly cache = new Map<string, CachedResults>();
  private readonly providerRequests: number[] = [];

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('FREESOUND_API_KEY');
  }

  async search(query: string): Promise<LicensedSoundtrack[]> {
    const normalizedQuery = this.validateQuery(query);
    const cacheKey = normalizedQuery.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.items;

    if (!this.apiKey) {
      throw new ServiceUnavailableException('Licensed sound search is not configured on the server');
    }

    this.enforceRateLimit();
    const url = new URL('https://freesound.org/apiv2/search/');
    url.search = new URLSearchParams({
      query: normalizedQuery,
      page_size: '40',
      sort: 'downloads_desc',
      filter: 'license:"http://creativecommons.org/publicdomain/zero/1.0/"',
      fields: 'id,name,username,url,license,previews,duration',
    }).toString();

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        headers: { Authorization: `Token ${this.apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      throw new ServiceUnavailableException('Licensed sound search could not be reached');
    }
    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      throw new HttpException('Licensed sound search is temporarily rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!response.ok) {
      throw new ServiceUnavailableException('Licensed sound search failed');
    }

    let payload: FreesoundResponse;
    try {
      payload = await response.json() as FreesoundResponse;
    } catch {
      throw new ServiceUnavailableException('Licensed sound search returned an invalid response');
    }
    const results = Array.isArray(payload.results) ? payload.results : [];
    const items = results
      .map(result => this.toSoundtrack(result))
      .filter((item): item is LicensedSoundtrack => item !== null)
      .slice(0, 10);

    this.cache.set(cacheKey, { expiresAt: Date.now() + CACHE_DURATION, items });
    if (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    return items;
  }

  private toSoundtrack(value: unknown): LicensedSoundtrack | null {
    if (typeof value !== 'object' || value === null) return null;
    const result = value as FreesoundResult & { id?: unknown };
    const id = result.id;
    const name = typeof result.name === 'string' ? result.name.trim() : '';
    const creator = typeof result.username === 'string' ? result.username.trim() : '';
    const duration = result.duration;
    const previewUrl = this.safeFreesoundUrl(
      typeof result.previews === 'object' && result.previews !== null
        ? (result.previews as Record<string, unknown>)['preview-hq-mp3']
        : undefined,
    );
    const sourceUrl = this.safeFreesoundUrl(result.url, true);

    if (
      !Number.isSafeInteger(id) ||
      typeof duration !== 'number' ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !name ||
      !creator ||
      !this.isCc0License(result.license) ||
      !previewUrl ||
      !sourceUrl
    ) return null;

    return {
      id: id as number,
      name: name.slice(0, 180),
      creator: creator.slice(0, 100),
      previewUrl,
      sourceUrl,
      licenseUrl: CC0_LICENSE_URL,
      durationSeconds: Math.min(Math.round(duration), 900),
    };
  }

  private isCc0License(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') &&
        url.hostname === 'creativecommons.org' &&
        url.pathname === '/publicdomain/zero/1.0/' &&
        !url.search &&
        !url.hash;
    } catch {
      return false;
    }
  }

  private safeFreesoundUrl(value: unknown, source = false): string | null {
    if (typeof value !== 'string') return null;
    try {
      const url = new URL(value);
      const trustedHost = url.hostname === 'freesound.org' ||
        url.hostname.endsWith('.freesound.org');
      const secureEnough = url.protocol === 'https:' || (source && url.protocol === 'http:');
      if (!secureEnough || !trustedHost) return null;
      if (source && url.hostname !== 'freesound.org' && url.hostname !== 'www.freesound.org') return null;
      url.protocol = 'https:';
      return url.toString();
    } catch {
      return null;
    }
  }

  private validateQuery(value: string): string {
    if (typeof value !== 'string') throw new BadRequestException('A sound search query is required');
    const normalized = value.trim().replace(/\s+/g, ' ');
    if (!normalized || normalized.length > 100 || /[\u0000-\u001f]/.test(normalized)) {
      throw new BadRequestException('The sound search query must be between 1 and 100 characters');
    }
    const uniqueWords = normalized
      .toLowerCase()
      .split(' ')
      .filter((word, index, words) => word.length > 0 && words.indexOf(word) === index);
    return uniqueWords.slice(0, 6).join(' ');
  }

  private enforceRateLimit(): void {
    const now = Date.now();
    while (this.providerRequests.length && this.providerRequests[0]! <= now - 60_000) {
      this.providerRequests.shift();
    }
    if (this.providerRequests.length >= MAX_REQUESTS_PER_MINUTE) {
      throw new HttpException('Licensed sound search is temporarily rate limited', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.providerRequests.push(now);
  }
}
