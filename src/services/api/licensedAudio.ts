import { API_BASE_URL } from './backendApi';

export type LicensedSoundtrack = {
  id: number;
  name: string;
  creator: string;
  previewUrl: string;
  sourceUrl: string;
  licenseUrl: string;
  durationSeconds: number;
};

function isSoundtrackList(value: unknown): value is LicensedSoundtrack[] {
  return Array.isArray(value) && value.every(item =>
    typeof item === 'object' && item !== null &&
    'id' in item && typeof item.id === 'number' &&
    'name' in item && typeof item.name === 'string' &&
    'creator' in item && typeof item.creator === 'string' &&
    'previewUrl' in item && typeof item.previewUrl === 'string' &&
    'sourceUrl' in item && typeof item.sourceUrl === 'string' &&
    'licenseUrl' in item && typeof item.licenseUrl === 'string' &&
    'durationSeconds' in item && typeof item.durationSeconds === 'number',
  );
}

export async function searchLicensedSoundtracks(query: string): Promise<LicensedSoundtrack[]> {
  const url = new URL(`${API_BASE_URL}/media/soundtracks`);
  url.searchParams.set('query', query);
  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Licensed soundtrack search failed (${response.status})`);
  const payload: unknown = await response.json();
  if (!isSoundtrackList(payload)) throw new Error('Licensed soundtrack service returned an invalid response');
  return payload;
}
