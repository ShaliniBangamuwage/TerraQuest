import { API_BASE_URL } from './backendApi';

export type RestCountry = {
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
  maps?: { googleMaps?: string; openStreetMaps?: string };
};

async function request<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Country service returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export function fetchCountries(): Promise<RestCountry[]> {
  return request<RestCountry[]>(`${API_BASE_URL}/countries`);
}

export function fetchCountryByCode(code: string): Promise<RestCountry[]> {
  return request<RestCountry[]>(`${API_BASE_URL}/countries/${encodeURIComponent(code)}`);
}
