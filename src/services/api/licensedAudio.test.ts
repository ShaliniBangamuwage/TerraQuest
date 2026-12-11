import { API_BASE_URL } from './backendApi';
import { searchLicensedSoundtracks } from './licensedAudio';

jest.mock('./backendApi', () => ({ API_BASE_URL: 'https://api.terraquest.test/api' }));

describe('searchLicensedSoundtracks', () => {
  afterEach(() => jest.restoreAllMocks());

  it('uses the backend service without exposing provider credentials to the client', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([{
      id: 8,
      name: 'Forest ambience',
      creator: 'field-recorder',
      previewUrl: 'https://cdn.freesound.org/previews/8/8-hq.mp3',
      sourceUrl: 'https://freesound.org/s/8/',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      durationSeconds: 14,
    }]), { status: 200 }));

    await expect(searchLicensedSoundtracks('forest ambience')).resolves.toHaveLength(1);
    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(requestedUrl.origin).toBe(new URL(API_BASE_URL).origin);
    expect(requestedUrl.pathname).toBe('/api/media/soundtracks');
    expect(requestedUrl.searchParams.get('query')).toBe('forest ambience');
    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty('headers');
  });

  it('rejects invalid provider payloads rather than silently accepting them', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await expect(searchLicensedSoundtracks('travel ambience'))
      .rejects.toThrow('Licensed soundtrack service returned an invalid response');
  });
});
