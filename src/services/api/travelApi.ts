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

export async function fetchNearbyPlaces(latitude: number, longitude: number, category: string): Promise<NearbyPlace[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    category,
  });
  return authenticatedJson<NearbyPlace[]>(`/google/nearby?${params.toString()}`);
}

export async function fetchRoute(origin: string, destination: string, mode: 'walking' | 'driving'): Promise<RouteSummary> {
  const params = new URLSearchParams({ origin, destination, mode });
  return authenticatedJson<RouteSummary>(`/google/route?${params.toString()}`);
}
