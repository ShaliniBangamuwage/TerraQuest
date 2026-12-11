import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

export type NearbyPlace = {
  id: string;
  name: string;
  category: string;
  address?: string;
  latitude: number;
  longitude: number;
  mapsUrl: string;
};

export type ReverseGeocodedAddress = {
  city: string | null;
  subregion: string | null;
  region: string | null;
  country: string | null;
};

type OverpassElement = {
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

const categoryFilters: Record<string, string[]> = {
  tourist_attraction: ['tourism=attraction', 'tourism=museum', 'historic=monument'],
  restaurant: ['amenity=restaurant', 'amenity=cafe'],
  hotel: ['tourism=hotel', 'tourism=guest_house', 'tourism=hostel'],
  hospital: ['amenity=hospital'],
  pharmacy: ['amenity=pharmacy'],
  atm: ['amenity=atm'],
  supermarket: ['shop=supermarket'],
  gas_station: ['amenity=fuel'],
  public_transport: ['amenity=bus_station', 'railway=station'],
};

@Injectable()
export class FreeProvidersService {
  private readonly providerRequests = new Map<string, number[]>();
  private readonly nearbyCache = new Map<string, { expiresAt: number; items: NearbyPlace[] }>();
  private readonly reverseGeocodeCache = new Map<string, { expiresAt: number; address: ReverseGeocodedAddress }>();

  async nearbyPlaces(latitude: number, longitude: number, category = 'tourist_attraction'): Promise<NearbyPlace[]> {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new BadRequestException('Latitude or longitude is invalid.');
    }
    const filters = categoryFilters[category];
    if (!filters) throw new BadRequestException('Unsupported nearby-place category.');
    const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)},${category}`;
    const cached = this.nearbyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.items;
    this.enforceProviderLimit('overpass', 20);
    const clauses = filters.map(filter => {
      const [key, value] = filter.split('=');
      return `(nwr["${key}"="${value}"](around:5000,${latitude},${longitude});)`;
    }).join('');
    const query = `[out:json][timeout:12];(${clauses});out center 30;`;
    let response: Response | null = null;
    const endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
      'https://overpass.nchc.org.tw/api/interpreter',
    ];
    for (const endpoint of endpoints) {
      try {
        const candidate = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, {
          signal: AbortSignal.timeout(15_000),
          headers: { 'User-Agent': 'TerraQuest/4.0 (offline travel companion)' },
        });
        if (candidate.ok) {
          response = candidate;
          break;
        }
        if (candidate.status === 429) continue;
      } catch {
        continue;
      }
    }
    if (!response) {
      throw new ServiceUnavailableException('OpenStreetMap nearby search is temporarily unavailable.');
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException('OpenStreetMap returned an invalid response.');
    }
    const elements = typeof payload === 'object' && payload !== null && 'elements' in payload &&
      Array.isArray(payload.elements) ? payload.elements as OverpassElement[] : [];
    const places = elements.flatMap((element): NearbyPlace[] => {
      const latitudeValue = element.lat ?? element.center?.lat;
      const longitudeValue = element.lon ?? element.center?.lon;
      const name = element.tags?.name?.trim();
      if (!Number.isFinite(latitudeValue) || !Number.isFinite(longitudeValue) || !name) return [];
      const street = element.tags?.['addr:street'];
      const house = element.tags?.['addr:housenumber'];
      const city = element.tags?.['addr:city'];
      const address = [house, street, city].filter(Boolean).join(' ').trim();
      return [{
        id: `osm-${element.id ?? `${latitudeValue}-${longitudeValue}`}`,
        name,
        category,
        ...(address ? { address } : {}),
        latitude: latitudeValue!,
        longitude: longitudeValue!,
        mapsUrl: `https://www.openstreetmap.org/?mlat=${latitudeValue}&mlon=${longitudeValue}#map=17/${latitudeValue}/${longitudeValue}`,
      }];
    }).slice(0, 30);
    if (places.length) {
      this.nearbyCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, items: places });
    }
    return places;
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodedAddress> {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new BadRequestException('Latitude or longitude is invalid.');
    }
    const cacheKey = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    const cached = this.reverseGeocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.address;

    this.enforceProviderLimit('nominatim', 10);
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.search = new URLSearchParams({
      format: 'jsonv2',
      latitude: String(latitude),
      longitude: String(longitude),
      zoom: '10',
      addressdetails: '1',
    }).toString();
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(12_000),
        headers: { 'User-Agent': 'TerraQuest/4.0 (offline travel companion)' },
      });
    } catch {
      throw new ServiceUnavailableException('OpenStreetMap reverse geocoding is temporarily unavailable.');
    }
    if (response.status === 429) {
      throw new HttpException('OpenStreetMap reverse geocoding is temporarily rate limited.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!response.ok) {
      throw new ServiceUnavailableException('OpenStreetMap reverse geocoding is temporarily unavailable.');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException('OpenStreetMap returned an invalid address response.');
    }
    const address = typeof payload === 'object' && payload !== null && 'address' in payload &&
      typeof payload.address === 'object' && payload.address !== null
      ? payload.address as Record<string, unknown>
      : null;
    if (!address) {
      throw new ServiceUnavailableException('OpenStreetMap returned an invalid address response.');
    }
    const firstString = (...values: unknown[]) => values.find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    )?.trim() ?? null;
    const result: ReverseGeocodedAddress = {
      city: firstString(address.city, address.town, address.village, address.municipality, address.hamlet),
      subregion: firstString(address.county, address.state_district),
      region: firstString(address.state, address.region),
      country: firstString(address.country),
    };
    if (this.reverseGeocodeCache.size >= 500) {
      const oldest = this.reverseGeocodeCache.keys().next().value;
      if (oldest) this.reverseGeocodeCache.delete(oldest);
    }
    this.reverseGeocodeCache.set(cacheKey, { expiresAt: Date.now() + 24 * 60 * 60_000, address: result });
    return result;
  }

  async route(origin: string, destination: string, mode: 'walking' | 'driving') {
    if (!origin.trim() || !destination.trim() || origin.length > 200 || destination.length > 200) {
      throw new BadRequestException('Route origin and destination are required.');
    }
    if (mode !== 'walking' && mode !== 'driving') {
      throw new BadRequestException('Route mode must be walking or driving.');
    }
    const originPoint = await this.resolvePoint(origin);
    const destinationPoint = await this.resolvePoint(destination);
    this.enforceProviderLimit('osrm', 20);
    const profile = mode === 'walking' ? 'foot' : 'driving';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${originPoint.longitude},${originPoint.latitude};${destinationPoint.longitude},${destinationPoint.latitude}?overview=false&steps=false`;
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new ServiceUnavailableException('Free route planning is temporarily unavailable.');
    }
    if (response.status === 429) {
      throw new HttpException('Route planning is temporarily rate limited.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!response.ok) throw new ServiceUnavailableException('Free route planning is temporarily unavailable.');
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException('Route planner returned an invalid response.');
    }
    const route = typeof payload === 'object' && payload !== null && 'routes' in payload &&
      Array.isArray(payload.routes) ? payload.routes[0] : undefined;
    const meters = typeof route === 'object' && route !== null && 'distance' in route &&
      typeof route.distance === 'number' ? route.distance : undefined;
    const seconds = typeof route === 'object' && route !== null && 'duration' in route &&
      typeof route.duration === 'number' ? route.duration : undefined;
    if (!meters || !seconds || meters < 0 || seconds < 0) {
      throw new ServiceUnavailableException('No usable route was returned.');
    }
    const minutes = Math.max(1, Math.round(seconds / 60));
    const durationText = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60 ? `${minutes % 60} min` : ''}`.trim();
    const distanceText = meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
    return {
      distanceText,
      durationText,
      mapsUrl: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_${mode === 'walking' ? 'foot' : 'car'}&route=${originPoint.latitude}%2C${originPoint.longitude}%3B${destinationPoint.latitude}%2C${destinationPoint.longitude}`,
    };
  }

  async translate(text: string, source: string, target: string) {
    if (!text.trim() || text.length > 5000) {
      throw new BadRequestException('Text to translate must contain 1 to 5,000 characters.');
    }
    if (!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(target) ||
        (source && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(source))) {
      throw new BadRequestException('Source or target language code is invalid.');
    }
    this.enforceProviderLimit('mymemory', 20);
    const langPair = `${source || 'en'}|${target}`;
    const url = new URL('https://api.mymemory.translated.net/get');
    url.searchParams.set('q', text.trim());
    url.searchParams.set('langpair', langPair);
    let response: Response;
    try {
      response = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new ServiceUnavailableException('Free translation is temporarily unavailable.');
    }
    if (response.status === 429) {
      throw new HttpException('Translation is temporarily rate limited.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!response.ok) throw new ServiceUnavailableException('Free translation is temporarily unavailable.');
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ServiceUnavailableException('Translation returned an invalid response.');
    }
    const translatedText = typeof payload === 'object' && payload !== null && 'responseData' in payload &&
      typeof payload.responseData === 'object' && payload.responseData !== null &&
      'translatedText' in payload.responseData && typeof payload.responseData.translatedText === 'string'
      ? payload.responseData.translatedText.trim()
      : '';
    if (!translatedText) throw new ServiceUnavailableException('No free translation was returned.');
    return { translatedText };
  }

  private async resolvePoint(value: string): Promise<{ latitude: number; longitude: number }> {
    const coordinates = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(value.trim());
    if (coordinates) {
      const latitude = Number(coordinates[1]);
      const longitude = Number(coordinates[2]);
      if (latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) {
        return { latitude, longitude };
      }
    }
    this.enforceProviderLimit('nominatim', 10);
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', value);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(12_000),
        headers: { 'User-Agent': 'TerraQuest/4.0 (offline travel companion)' },
      });
    } catch {
      throw new ServiceUnavailableException('A route location could not be resolved.');
    }
    if (!response.ok) throw new ServiceUnavailableException('A route location could not be resolved.');
    const results = await response.json() as unknown;
    const first = Array.isArray(results) ? results[0] : undefined;
    const latitude = typeof first === 'object' && first !== null && 'lat' in first ? Number(first.lat) : NaN;
    const longitude = typeof first === 'object' && first !== null && 'lon' in first ? Number(first.lon) : NaN;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new BadRequestException(`Route location "${value}" could not be found.`);
    }
    return { latitude, longitude };
  }

  private enforceProviderLimit(provider: string, limit: number): void {
    const now = Date.now();
    const requests = this.providerRequests.get(provider) ?? [];
    const recent = requests.filter(timestamp => timestamp > now - 60_000);
    if (recent.length >= limit) {
      throw new HttpException(`${provider} is temporarily rate limited.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
    this.providerRequests.set(provider, recent);
  }
}
