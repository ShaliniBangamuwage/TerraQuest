import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

export type Country = {
  cca2?: string;
  cca3: string;
  name: { common: string; official: string };
  capital?: string[];
  region?: string;
  subregion?: string;
  population?: number;
  area?: number;
  latlng?: [number, number];
  languages?: Record<string, string>;
  currencies?: Record<string, { name: string; symbol?: string }>;
  timezones?: string[];
  idd?: { root?: string; suffixes?: string[] };
  borders?: string[];
  flags?: { png?: string; svg?: string; alt?: string };
};

type V5Capital = string | { name?: string };
type V5Country = {
  codes?: { alpha_2?: string; alpha_3?: string };
  names?: { common?: string; official?: string };
  capitals?: V5Capital | V5Capital[] | null;
  region?: string;
  subregion?: string;
  population?: number;
  area?: { kilometers?: number } | number;
  coordinates?: { lat?: number; lng?: number };
  languages?: Array<{ bcp47?: string; iso639_1?: string; name?: string }> | Record<string, string>;
  currencies?: Array<{ code?: string; name?: string; symbol?: string }> | Record<string, { name: string; symbol?: string }>;
  timezones?: string[];
  calling_codes?: string | string[];
  borders?: string | string[];
  flag?: { url_png?: string; url_svg?: string; description?: string };
};
type V5Response = {
  success?: boolean;
  data?: {
    objects?: V5Country[];
    meta?: { total?: number };
  };
};

const API_URL = 'https://api.restcountries.com/countries/v5';
const RESPONSE_FIELDS = [
  'codes.alpha_2',
  'codes.alpha_3',
  'names.common',
  'names.official',
  'capitals',
  'region',
  'subregion',
  'population',
  'area.kilometers',
  'coordinates.lat',
  'coordinates.lng',
  'languages',
  'currencies',
  'timezones',
  'calling_codes',
  'borders',
  'flag.url_png',
  'flag.url_svg',
  'flag.description',
].join(',');

@Injectable()
export class CountriesService {
  constructor(private readonly config: ConfigService) {}

  async list(): Promise<Country[]> {
    const countries: Country[] = [];
    let offset = 0;
    let total = 0;

    do {
      const page = await this.fetchPage(new URLSearchParams({
        limit: '100',
        offset: String(offset),
      }));
      if (page.recordCount === 0 && offset < page.total) {
        throw new ServiceUnavailableException('Country data provider returned an incomplete catalogue');
      }
      countries.push(...page.countries);
      offset += page.recordCount;
      total = page.total;
    } while (offset < total);

    return countries;
  }

  async search(query: string): Promise<Country[]> {
    const safeQuery = this.text(query, 'query', 80);
    const page = await this.fetchPage(new URLSearchParams({
      q: safeQuery,
      limit: '8',
    }));
    return page.countries;
  }

  async findByCode(code: string): Promise<Country[]> {
    if (!/^[A-Za-z]{2,3}$/.test(code)) {
      throw new NotFoundException('No country matches that country code');
    }
    const page = await this.fetchPage(new URLSearchParams({
      'codes.alpha_3': code.toUpperCase(),
      limit: '1',
    }));
    return page.countries;
  }

  private text(value: unknown, label: string, maxLength: number): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
      throw new BadRequestException(`${label} is invalid`);
    }
    return value.trim();
  }

  private async fetchPage(parameters: URLSearchParams): Promise<{
    countries: Country[];
    recordCount: number;
    total: number;
  }> {
    const apiKey = this.config.get<string>('REST_COUNTRIES_API_KEY');
    if (!apiKey) {
      throw new ServiceUnavailableException('REST Countries API key is not configured on the backend');
    }

    parameters.set('response_fields', RESPONSE_FIELDS);
    const url = new URL(API_URL);
    url.search = parameters.toString();

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ServiceUnavailableException('Country data provider is temporarily unavailable');
    }

    if (response.status === 404) throw new NotFoundException('No country matches that query');
    if (!response.ok) {
      throw new ServiceUnavailableException('REST Countries rejected the backend API request');
    }

    let payload: V5Response;
    try {
      payload = await response.json() as V5Response;
    } catch {
      throw new ServiceUnavailableException('Country data provider returned an invalid response');
    }

    const records = payload.data?.objects;
    const total = payload.data?.meta?.total;
    if (payload.success === false || !Array.isArray(records) || typeof total !== 'number' || !Number.isInteger(total) || total < 0) {
      throw new ServiceUnavailableException('Country data provider returned an invalid response');
    }

    return {
      countries: records
        .map(country => this.normalize(country))
        .filter((country): country is Country => country !== null),
      recordCount: records.length,
      total,
    };
  }

  private normalize(country: V5Country): Country | null {
    const rawCode = country.codes?.alpha_3;
    const commonName = country.names?.common?.trim();
    if (typeof rawCode !== 'string' || !/^[A-Z]{3}$/i.test(rawCode) || !commonName) return null;
    const cca3 = rawCode.toUpperCase();

    const capitalRecords = Array.isArray(country.capitals)
      ? country.capitals
      : country.capitals ? [country.capitals] : [];
    const capital = capitalRecords.flatMap(item =>
      typeof item === 'string' ? [item] : item.name ? [item.name] : [],
    );
    const languages = Array.isArray(country.languages)
      ? Object.fromEntries(country.languages.flatMap((language, index) =>
        language.name
          ? [[language.iso639_1 ?? language.bcp47 ?? `language-${index + 1}`, language.name]]
          : [],
      ))
      : country.languages ?? {};
    const currencies = Array.isArray(country.currencies)
      ? Object.fromEntries(country.currencies.flatMap(currency =>
        currency.code && currency.name
          ? [[currency.code, { name: currency.name, ...(currency.symbol ? { symbol: currency.symbol } : {}) }]]
          : [],
      ))
      : country.currencies ?? {};
    const callingCodes = country.calling_codes
      ? Array.isArray(country.calling_codes) ? country.calling_codes : [country.calling_codes]
      : [];
    const borders = country.borders
      ? Array.isArray(country.borders) ? country.borders : [country.borders]
      : [];
    const area = typeof country.area === 'number' ? country.area : country.area?.kilometers;
    const flags = country.flag
      ? {
        ...(country.flag.url_png ? { png: country.flag.url_png } : {}),
        ...(country.flag.url_svg ? { svg: country.flag.url_svg } : {}),
        ...(country.flag.description ? { alt: country.flag.description } : {}),
      }
      : undefined;

    return {
      cca2: country.codes?.alpha_2?.match(/^[A-Z]{2}$/i) ? country.codes.alpha_2.toUpperCase() : undefined,
      cca3,
      name: { common: commonName, official: country.names?.official ?? commonName },
      ...(capital.length ? { capital } : {}),
      ...(country.region ? { region: country.region } : {}),
      ...(country.subregion ? { subregion: country.subregion } : {}),
      ...(typeof country.population === 'number' ? { population: country.population } : {}),
      ...(typeof area === 'number' ? { area } : {}),
      ...(typeof country.coordinates?.lat === 'number' && typeof country.coordinates.lng === 'number'
        ? { latlng: [country.coordinates.lat, country.coordinates.lng] as [number, number] }
        : {}),
      ...(Object.keys(languages).length ? { languages } : {}),
      ...(Object.keys(currencies).length ? { currencies } : {}),
      ...(country.timezones ? { timezones: country.timezones } : {}),
      ...(callingCodes.length ? { idd: { root: callingCodes[0] } } : {}),
      ...(borders.length ? { borders } : {}),
      ...(flags ? { flags } : {}),
    };
  }
}
