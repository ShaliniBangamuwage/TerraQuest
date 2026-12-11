import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LicensedAudioService } from './licensed-audio.service';

function createService(apiKey?: string) {
  const config = {
    get: jest.fn((key: string) => key === 'FREESOUND_API_KEY' ? apiKey : undefined),
  } as unknown as ConfigService;
  return new LicensedAudioService(config);
}

describe('LicensedAudioService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns only validated CC0 results with HTTPS Freesound URLs', async () => {
    const service = createService('test-key');
    const request = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      results: [
        {
          id: 12,
          name: 'Coastal ambience',
          username: 'sound-author',
          url: 'https://freesound.org/s/12/',
          license: 'http://creativecommons.org/publicdomain/zero/1.0/',
          duration: 18.4,
          previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/previews/12/12-hq.mp3' },
        },
        {
          id: 13,
          name: 'Restricted audio',
          username: 'sound-author',
          url: 'https://freesound.org/s/13/',
          license: 'https://creativecommons.org/licenses/by/4.0/',
          duration: 10,
          previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/previews/13/13-hq.mp3' },
        },
        {
          id: 14,
          name: 'Unsafe preview',
          username: 'sound-author',
          url: 'https://freesound.org/s/14/',
          license: 'https://creativecommons.org/publicdomain/zero/1.0/',
          duration: 10,
          previews: { 'preview-hq-mp3': 'https://attacker.example/audio.mp3' },
        },
      ],
    }), { status: 200 }));

    await expect(service.search('coastal travel')).resolves.toEqual([{
      id: 12,
      name: 'Coastal ambience',
      creator: 'sound-author',
      previewUrl: 'https://cdn.freesound.org/previews/12/12-hq.mp3',
      sourceUrl: 'https://freesound.org/s/12/',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      durationSeconds: 18,
    }]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toContain('/apiv2/search/');
    expect(request.mock.calls[0]?.[1]).toMatchObject({
      headers: { Authorization: 'Token test-key' },
    });
    const searchUrl = new URL(String(request.mock.calls[0]?.[0]));
    expect(searchUrl.searchParams.get('filter')).toContain('publicdomain/zero/1.0');
    expect(searchUrl.searchParams.get('fields')).toContain('previews');
  });

  it('returns cached metadata without repeating provider requests', async () => {
    const service = createService('test-key');
    const request = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      results: [{
        id: 22,
        name: 'Forest ambience',
        username: 'creator',
        url: 'https://freesound.org/s/22/',
        license: 'https://creativecommons.org/publicdomain/zero/1.0/',
        duration: 8,
        previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/previews/22/22-hq.mp3' },
      }],
    }), { status: 200 }));

    await service.search('forest');
    await service.search('forest');

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('fails explicitly when credentials are not configured', async () => {
    await expect(createService().search('travel ambience'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects empty or oversized queries', async () => {
    const service = createService('test-key');
    await expect(service.search('  ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.search('x'.repeat(101))).rejects.toBeInstanceOf(BadRequestException);
  });
});
