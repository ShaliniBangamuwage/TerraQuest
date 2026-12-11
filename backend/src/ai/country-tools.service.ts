import { Injectable, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { CountriesService, type Country } from '../countries/countries.service';
import { PrismaService } from '../prisma/prisma.service';

type FrankfurterRate = {
  base: string;
  quote: string;
  date: string;
  rate: number;
};

@Injectable()
export class CountryToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: CountriesService,
  ) {}

  async searchCountries(query: string) {
    const safeQuery = this.text(query, 'query', 80);
    const data = await this.countries.search(safeQuery);
    return data.slice(0, 8).map(country => this.summary(country));
  }

  async countryDetails(code: string): Promise<Country> {
    const safeCode = this.code(code);
    const data = await this.countries.findByCode(safeCode);
    if (!data[0]) throw new BadRequestException('No country matches that country code');
    return data[0];
  }

  async compareCountries(codes: string[]) {
    if (!Array.isArray(codes) || codes.length !== 2) {
      throw new BadRequestException('Country comparison requires exactly two country codes');
    }
    return Promise.all(codes.map(async code => this.summary(await this.countryDetails(code))));
  }

  async currentWeather(code: string) {
    const country = await this.countryDetails(code);
    if (!country.latlng || country.latlng.length !== 2) {
      throw new BadRequestException('Verified coordinates are unavailable for this country');
    }
    const [latitude, longitude] = country.latlng;
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code',
      timezone: 'auto',
    }).toString();
    return this.fetchJson(url.toString());
  }

  async convertCurrency(amount: number, from: string, to: string) {
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
      throw new BadRequestException('Amount must be greater than zero and at most one billion');
    }
    const source = this.code(from);
    const target = this.code(to);
    if (source === target) {
      return {
        amount,
        base: source,
        date: new Date().toISOString().slice(0, 10),
        rates: { [target]: amount },
      };
    }

    const url = new URL('https://api.frankfurter.dev/v2/rates');
    url.search = new URLSearchParams({ base: source, quotes: target }).toString();
    const result = await this.fetchJson<unknown>(url.toString());
    if (!Array.isArray(result)) {
      throw new ServiceUnavailableException('Exchange-rate provider returned an invalid response.');
    }
    const entry = (result as unknown[]).find((item): item is FrankfurterRate =>
      typeof item === 'object' &&
      item !== null &&
      'base' in item &&
      item.base === source &&
      'quote' in item &&
      item.quote === target &&
      'date' in item &&
      typeof item.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
      'rate' in item &&
      typeof item.rate === 'number' &&
      Number.isFinite(item.rate) &&
      item.rate > 0,
    );
    if (!entry) {
      throw new ServiceUnavailableException('No exchange rate is available for this currency pair.');
    }
    return {
      amount,
      base: source,
      date: entry.date,
      rates: { [target]: amount * entry.rate },
    };
  }

  async worldTime(code: string) {
    const country = await this.countryDetails(code);
    return {
      country: country.name.common,
      timezones: country.timezones ?? [],
      retrievedAt: new Date().toISOString(),
      note: 'REST Countries provides UTC offsets, not IANA zones; exact local DST time is not inferred.',
    };
  }

  async userFavourites(userId: string) {
    const favourites = await this.prisma.favourite.findMany({
      where: { userId },
      select: { countryCode: true, countrySnapshot: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return favourites.map(item => ({
      countryCode: item.countryCode,
      country: item.countrySnapshot,
    }));
  }

  async itinerary(destination: string, days: number, interests: string[]) {
    if (!Number.isInteger(days) || days < 1 || days > 14) {
      throw new BadRequestException('Itinerary length must be between 1 and 14 days');
    }
    const country = await this.countryDetails(destination);
    const safeInterests = Array.isArray(interests)
      ? interests.filter(item => typeof item === 'string').slice(0, 8).map(item => item.slice(0, 50))
      : [];
    return {
      country: this.summary(country),
      days: Array.from({ length: days }, (_, index) => ({
        day: index + 1,
        focus: safeInterests.length ? safeInterests[index % safeInterests.length] : 'Explore verified regional and cultural context',
        verifiedPlanningNote: 'This is a planning outline, not a list of verified venues, opening hours, prices, or transit schedules.',
      })),
    };
  }

  private summary(country: Country) {
    return {
      code: country.cca3,
      name: country.name.common,
      officialName: country.name.official,
      capital: country.capital?.[0] ?? null,
      region: country.region ?? null,
      subregion: country.subregion ?? null,
      population: country.population ?? null,
      areaKm2: country.area ?? null,
      languages: Object.values(country.languages ?? {}),
      currencies: country.currencies ?? {},
      flag: country.flags?.png ?? null,
      coordinates: country.latlng ?? null,
      timezones: country.timezones ?? [],
    };
  }

  private text(value: unknown, label: string, maxLength: number): string {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
      throw new BadRequestException(`${label} is invalid`);
    }
    return value.trim();
  }

  private code(value: unknown): string {
    if (typeof value !== 'string' || !/^[A-Za-z]{2,3}$/.test(value)) {
      throw new BadRequestException('Country or currency code is invalid');
    }
    return value.toUpperCase();
  }

  private async fetchJson<T>(url: string): Promise<T> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new ServiceUnavailableException(`Data provider returned ${response.status}`);
      return await response.json() as T;
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Country data provider is temporarily unavailable');
    }
  }
}
