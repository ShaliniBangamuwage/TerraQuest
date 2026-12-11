import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { GoogleService } from './google.service';

function providerResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('GoogleService', () => {
  let service: GoogleService;
  const fetchMock = jest.spyOn(globalThis, 'fetch');

  beforeEach(async () => {
    fetchMock.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        GoogleService,
        {
          provide: ConfigService,
          useValue: {
            get: (name: string, fallback?: string) => ({
              GOOGLE_PLACES_API_KEY: 'places-test-key',
              GOOGLE_ROUTES_API_KEY: 'routes-test-key',
              GOOGLE_TRANSLATE_API_KEY: 'translate-test-key',
              GOOGLE_API_TIMEOUT_MS: '5000',
            }[name] ?? fallback),
          },
        },
      ],
    }).compile();
    service = module.get(GoogleService);
  });

  afterAll(() => fetchMock.mockRestore());

  it('uses Places API (New) with a narrow field mask and validates returned places', async () => {
    fetchMock.mockResolvedValueOnce(providerResponse({
      places: [
        {
          id: 'place-1',
          displayName: { text: 'Museum' },
          formattedAddress: '1 Main Street',
          location: { latitude: 35.1, longitude: 139.2 },
          rating: 4.7,
        },
        { id: 'incomplete', displayName: { text: 'No coordinates' }, location: {} },
      ],
    }));

    await expect(service.nearbyPlaces(35, 139, 'tourist_attraction')).resolves.toEqual([
      {
        id: 'place-1',
        name: 'Museum',
        category: 'tourist_attraction',
        address: '1 Main Street',
        latitude: 35.1,
        longitude: 139.2,
        rating: 4.7,
        mapsUrl: 'https://www.google.com/maps/search/?api=1&query_place_id=place-1',
      },
    ]);

    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://places.googleapis.com/v1/places:searchNearby');
    expect(options?.headers).toMatchObject({
      'X-Goog-Api-Key': 'places-test-key',
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating',
    });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      includedTypes: ['tourist_attraction'],
      locationRestriction: { circle: { center: { latitude: 35, longitude: 139 }, radius: 5000 } },
    });
  });

  it('uses Routes API and maps walking distance and duration', async () => {
    fetchMock.mockResolvedValueOnce(providerResponse({ routes: [{ distanceMeters: 1350, duration: '480s' }] }));

    await expect(service.route('35.1,139.2', '35.2,139.3', 'walking')).resolves.toEqual({
      distanceText: '1.4 km',
      durationText: '8 min',
      mapsUrl: 'https://www.google.com/maps/dir/?api=1&origin=35.1%2C139.2&destination=35.2%2C139.3&travelmode=walking',
    });

    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(options?.headers).toMatchObject({
      'X-Goog-Api-Key': 'routes-test-key',
      'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
    });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      travelMode: 'WALK',
      origin: { location: { latLng: { latitude: 35.1, longitude: 139.2 } } },
    });
  });

  it('uses the configured Cloud Translation key and returns only translated text', async () => {
    fetchMock.mockResolvedValueOnce(providerResponse({
      data: { translations: [{ translatedText: 'Hola' }] },
    }));

    await expect(service.translate('Hello', 'en', 'es')).resolves.toEqual({ translatedText: 'Hola' });
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://translation.googleapis.com/language/translate/v2');
    expect(options?.headers).toMatchObject({ 'X-Goog-Api-Key': 'translate-test-key' });
    expect(options?.method).toBe('POST');
  });

  it('rejects invalid coordinates and categories before contacting Google', async () => {
    await expect(service.nearbyPlaces(91, 0)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.nearbyPlaces(0, 0, 'not-a-place-type')).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid translation language code before contacting Google', async () => {
    await expect(service.translate('hello', '', 'invalid language')).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
