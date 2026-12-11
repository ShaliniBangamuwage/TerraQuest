import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type NearbyPlace = {
  id: string;
  name: string;
  category: string;
  address?: string;
  latitude: number;
  longitude: number;
  rating?: number;
  mapsUrl: string;
};

const placeTypes: Record<string, string> = {
  tourist_attraction: 'tourist_attraction',
  restaurant: 'restaurant',
  hotel: 'lodging',
  hospital: 'hospital',
  pharmacy: 'pharmacy',
  atm: 'atm',
  supermarket: 'supermarket',
  gas_station: 'gas_station',
  public_transport: 'transit_station',
};

type ProviderResponse = {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numericValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseLocation(value: string): { location: { latLng: { latitude: number; longitude: number } } } | { address: string } {
  const coordinates = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!coordinates) return { address: value };
  const latitude = Number(coordinates[1]);
  const longitude = Number(coordinates[2]);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new BadRequestException('Route coordinates are outside valid latitude/longitude ranges.');
  }
  return { location: { latLng: { latitude, longitude } } };
}

function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const seconds = Number.parseFloat(value.replace(/s$/, ''));
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

@Injectable()
export class GoogleService {
  constructor(private readonly config: ConfigService) {}

  async nearbyPlaces(latitude: number, longitude: number, category = 'tourist_attraction'): Promise<NearbyPlace[]> {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new BadRequestException('Latitude or longitude is invalid.');
    }
    const includedType = placeTypes[category];
    if (!includedType) throw new BadRequestException('Unsupported nearby-place category.');
    const apiKey = this.config.get<string>('GOOGLE_PLACES_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Places is not configured.');

    const response = await this.requestJson('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating',
      },
      body: JSON.stringify({
        includedTypes: [includedType],
        maxResultCount: 20,
        rankPreference: 'DISTANCE',
        locationRestriction: {
          circle: {
            center: { latitude, longitude },
            radius: 5000,
          },
        },
      }),
    }, 'Google Places');

    const results = isRecord(response) && Array.isArray(response.places) ? response.places : [];
    return results.flatMap((entry): NearbyPlace[] => {
      if (!isRecord(entry) || !isRecord(entry.location)) return [];
      const id = textValue(entry.id);
      const name = isRecord(entry.displayName) ? textValue(entry.displayName.text) : undefined;
      const placeLatitude = numericValue(entry.location.latitude);
      const placeLongitude = numericValue(entry.location.longitude);
      if (!id || !name || placeLatitude === undefined || placeLongitude === undefined ||
          placeLatitude < -90 || placeLatitude > 90 || placeLongitude < -180 || placeLongitude > 180) {
        return [];
      }
      const address = textValue(entry.formattedAddress);
      const rating = numericValue(entry.rating);
      return [{
        id,
        name,
        category,
        ...(address ? { address } : {}),
        latitude: placeLatitude,
        longitude: placeLongitude,
        ...(rating !== undefined && rating >= 0 && rating <= 5 ? { rating } : {}),
        mapsUrl: `https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(id)}`,
      }];
    });
  }

  async route(origin: string, destination: string, mode: 'walking' | 'driving') {
    if (!origin.trim() || origin.length > 200 || !destination.trim() || destination.length > 200) {
      throw new BadRequestException('Route origin and destination are required and must be under 200 characters.');
    }
    if (mode !== 'walking' && mode !== 'driving') {
      throw new BadRequestException('Route mode must be walking or driving.');
    }
    const apiKey = this.config.get<string>('GOOGLE_ROUTES_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Routes is not configured.');
    const response = await this.requestJson('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({
        origin: parseLocation(origin),
        destination: parseLocation(destination),
        travelMode: mode === 'walking' ? 'WALK' : 'DRIVE',
        computeAlternativeRoutes: false,
        languageCode: 'en',
        units: 'METRIC',
      }),
    }, 'Google Routes');

    const routes = isRecord(response) && Array.isArray(response.routes) ? response.routes : [];
    const first = routes[0];
    const meters = isRecord(first) ? numericValue(first.distanceMeters) : undefined;
    const durationText = isRecord(first) ? formatDuration(first.duration) : null;
    if (meters === undefined || meters < 0 || !durationText) {
      throw new ServiceUnavailableException('Google Routes did not return a usable route.');
    }
    return {
      distanceText: formatDistance(meters),
      durationText,
      mapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${mode}`,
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
    const apiKey = this.config.get<string>('GOOGLE_TRANSLATE_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Translation is not configured.');
    const response = await this.requestJson('https://translation.googleapis.com/language/translate/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
      body: JSON.stringify({ q: text.trim(), source: source || undefined, target, format: 'text' }),
    }, 'Google Translation');
    const data = isRecord(response) && isRecord(response.data) ? response.data : null;
    const translations = data && Array.isArray(data.translations) ? data.translations : [];
    const translation = translations[0];
    const translatedText = isRecord(translation) ? textValue(translation.translatedText) : undefined;
    if (!translatedText) throw new ServiceUnavailableException('Google Translation returned no translated text.');
    return { translatedText };
  }

  private async requestJson(url: string, init: RequestInit, provider: string): Promise<unknown> {
    const configuredTimeout = Number(this.config.get<string>('GOOGLE_API_TIMEOUT_MS', '12000'));
    const timeoutMs = Number.isInteger(configuredTimeout) && configuredTimeout >= 1000 && configuredTimeout <= 30000
      ? configuredTimeout
      : 12000;
    let response: ProviderResponse;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new ServiceUnavailableException(`${provider} request timed out.`);
      }
      throw new ServiceUnavailableException(`${provider} is temporarily unavailable.`);
    }
    if (!response.ok) {
      throw new ServiceUnavailableException(`${provider} request failed with status ${response.status}.`);
    }
    try {
      return await response.json();
    } catch {
      throw new ServiceUnavailableException(`${provider} returned an invalid response.`);
    }
  }
}
