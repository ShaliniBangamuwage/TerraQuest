import { authenticatedJson } from './backendApi';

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

export type RouteSummary = {
  distanceText: string | null;
  durationText: string | null;
  mapsUrl: string;
};

export type LocationAddress = {
  city: string | null;
  subregion: string | null;
  region: string | null;
  country: string | null;
};

export async function reverseGeocodeLocation(latitude: number, longitude: number): Promise<LocationAddress> {
  const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) });
  return authenticatedJson<LocationAddress>(`/providers/reverse-geocode?${params.toString()}`);
}

export async function fetchNearbyPlaces(
  latitude: number,
  longitude: number,
  category: string,
  signal?: AbortSignal,
): Promise<NearbyPlace[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    category,
  });
  return authenticatedJson<NearbyPlace[]>(
    `/providers/nearby?${params.toString()}`,
    signal ? { signal } : {},
  );
}

export async function fetchRoute(origin: string, destination: string, mode: 'walking' | 'driving'): Promise<RouteSummary> {
  const params = new URLSearchParams({ origin, destination, mode });
  return authenticatedJson<RouteSummary>(`/providers/route?${params.toString()}`);
}
