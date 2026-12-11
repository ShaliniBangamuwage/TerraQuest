import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { FreeProvidersService } from './free-providers.service';

describe('FreeProvidersService', () => {
  let service: FreeProvidersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [FreeProvidersService, { provide: ConfigService, useValue: new ConfigService() }],
    }).compile();
    service = module.get(FreeProvidersService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps Overpass elements to nearby-place results', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      elements: [{
        id: 123,
        lat: 35.6762,
        lon: 139.6503,
        tags: { name: 'Tokyo Restaurant', 'addr:street': 'Main Street', 'addr:city': 'Tokyo' },
      }],
    }), { status: 200 }));

    await expect(service.nearbyPlaces(35.6762, 139.6503, 'restaurant')).resolves.toMatchObject([{
      id: 'osm-123',
      name: 'Tokyo Restaurant',
      category: 'restaurant',
      latitude: 35.6762,
      longitude: 139.6503,
    }]);
    expect(fetch.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Accept: 'application/json' }),
    }));
  });

  it('falls back to Photon when every Overpass endpoint is unavailable', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('busy', { status: 502 }))
      .mockResolvedValueOnce(new Response('offline', { status: 503 }))
      .mockResolvedValueOnce(new Response('offline', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        features: [{
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [79.9061853, 6.8332612] },
          properties: {
            name: 'Grand Royal Restaurant',
            osm_key: 'amenity',
            osm_value: 'restaurant',
            osm_type: 'N',
            osm_id: 123,
          },
        }],
      }), { status: 200 }));

    await expect(service.nearbyPlaces(6.8229, 79.9005, 'restaurant')).resolves.toMatchObject([{
      id: 'osm-N123',
      name: 'Grand Royal Restaurant',
      category: 'restaurant',
      latitude: 6.8332612,
      longitude: 79.9061853,
    }]);
    expect(String(fetch.mock.calls[3]?.[0])).toContain('photon.komoot.io/reverse');
    expect(String(fetch.mock.calls[3]?.[0])).toContain('osm_tag=amenity%3Arestaurant');
  });

  it('coalesces concurrent searches within the same nearby cache cell', async () => {
    let resolveFetch!: (response: Response) => void;
    const response = new Promise<Response>(resolve => { resolveFetch = resolve; });
    const fetch = jest.spyOn(globalThis, 'fetch').mockReturnValue(response);

    const first = service.nearbyPlaces(6.8229, 79.9005, 'restaurant');
    const second = service.nearbyPlaces(6.8231, 79.9006, 'restaurant');
    expect(fetch).toHaveBeenCalledTimes(1);

    resolveFetch(new Response(JSON.stringify({ elements: [] }), { status: 200 }));
    await expect(Promise.all([first, second])).resolves.toEqual([[], []]);
  });

  it('caches a successful empty result instead of repeatedly querying providers', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [] }), { status: 200 }));

    await expect(service.nearbyPlaces(6.8229, 79.9005, 'restaurant')).resolves.toEqual([]);
    await expect(service.nearbyPlaces(6.8231, 79.9006, 'restaurant')).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('maps cached OpenStreetMap reverse-geocode fields', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      address: {
        city: 'Colombo',
        state: 'Western Province',
        country: 'Sri Lanka',
      },
    }), { status: 200 }));

    await expect(service.reverseGeocode(6.9271, 79.8612)).resolves.toEqual({
      city: 'Colombo',
      subregion: null,
      region: 'Western Province',
      country: 'Sri Lanka',
    });
    const requestUrl = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(requestUrl.origin + requestUrl.pathname).toBe('https://nominatim.openstreetmap.org/reverse');
    expect(requestUrl.searchParams.get('lat')).toBe('6.9271');
    expect(requestUrl.searchParams.get('lon')).toBe('79.8612');
    expect(requestUrl.searchParams.get('latitude')).toBeNull();
    expect(fetch.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      headers: { 'User-Agent': expect.any(String) },
    }));
    await service.reverseGeocode(6.9271, 79.8612);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('maps OSRM distance and duration to route summaries', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      routes: [{ distance: 1250, duration: 900 }],
    }), { status: 200 }));

    await expect(service.route('35.6762,139.6503', '35.6895,139.6917', 'walking')).resolves.toMatchObject({
      distanceText: '1.3 km',
      durationText: '15 min',
    });
  });

  it('maps MyMemory translated text', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      responseData: { translatedText: '¿Dónde está la estación de ferrocarril?' },
    }), { status: 200 }));

    await expect(service.translate('Where is the train station?', 'en', 'es')).resolves.toEqual({
      translatedText: '¿Dónde está la estación de ferrocarril?',
    });
  });
});
