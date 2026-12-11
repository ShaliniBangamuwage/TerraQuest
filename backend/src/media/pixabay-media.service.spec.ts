import { BadRequestException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PixabayMediaService } from './pixabay-media.service';

describe('PixabayMediaService', () => {
  let module: TestingModule;
  let service: PixabayMediaService;
  let cacheDirectory: string;

  beforeEach(async () => {
    cacheDirectory = await mkdtemp(join(tmpdir(), 'terraquest-pixabay-'));
    module = await Test.createTestingModule({
      providers: [
        PixabayMediaService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => key === 'PIXABAY_API_KEY'
              ? 'test-only-key'
              : key === 'PIXABAY_CACHE_DIR'
                ? cacheDirectory
                : undefined,
          },
        },
      ],
    }).compile();
    service = module.get(PixabayMediaService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await module.close();
    await rm(cacheDirectory, { recursive: true, force: true });
  });

  it('caches searches and hosts photo bytes behind a local asset URL', async () => {
    const pixabayResponse = new Response(JSON.stringify({
      hits: [{
        id: 42,
        pageURL: 'https://pixabay.com/photos/japan-42/',
        tags: 'japan, travel',
        user: 'TravelCreator',
        webformatURL: 'https://cdn.pixabay.com/photo/japan-42.jpg',
        webformatWidth: 640,
        webformatHeight: 420,
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const imageResponse = new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'image/jpeg' },
    });
    Object.defineProperty(imageResponse, 'url', { value: 'https://cdn.pixabay.com/photo/japan-42.jpg' });
    const providerRequest = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(pixabayResponse)
      .mockResolvedValueOnce(imageResponse);

    const firstSearch = await service.searchPhotos('Japan travel', '6');
    const cachedSearch = await service.searchPhotos('Japan travel', '6');
    const hosted = await service.getHostedPhoto('42');
    const cachedAsset = await service.getHostedPhoto('42');

    expect(firstSearch[0]).toMatchObject({
      url: '/api/media/photos/42/asset',
      creator: 'TravelCreator',
      source: 'Pixabay',
    });
    expect(cachedSearch).toEqual(firstSearch);
    expect(hosted.contentType).toBe('image/jpeg');
    expect([...hosted.body]).toEqual([1, 2, 3]);
    expect(cachedAsset.body).toEqual(hosted.body);
    expect(providerRequest).toHaveBeenCalledTimes(2);
  });

  it('prefers portrait videos and falls back to relevant landscape videos', async () => {
    const response = new Response(JSON.stringify({
      hits: [
        {
          id: 12,
          pageURL: 'https://pixabay.com/videos/travel-12/',
          tags: 'travel, city',
          user: 'CityCreator',
          duration: 15,
          videos: { medium: { url: 'https://cdn.pixabay.com/video/city.mp4', width: 1280, height: 720, thumbnail: 'https://cdn.pixabay.com/video/city.jpg' } },
        },
        {
          id: 13,
          pageURL: 'https://pixabay.com/videos/travel-13/',
          tags: 'travel, mountains',
          user: 'MountainCreator',
          duration: 12,
          videos: {
            large: { url: 'https://cdn.pixabay.com/video/mountain-large.mp4', width: 1080, height: 1920, thumbnail: 'https://cdn.pixabay.com/video/mountain.jpg' },
            medium: { url: 'https://cdn.pixabay.com/video/mountain-medium.mp4', width: 720, height: 1280, thumbnail: 'https://cdn.pixabay.com/video/mountain.jpg' },
            small: { url: 'https://cdn.pixabay.com/video/mountain-small.mp4', width: 360, height: 640, thumbnail: 'https://cdn.pixabay.com/video/mountain.jpg' },
          },
        },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const providerRequest = jest.spyOn(global, 'fetch').mockResolvedValue(response);

    await expect(service.searchPhotos('   ')).rejects.toBeInstanceOf(BadRequestException);
    const reels = await service.searchReels('travel', '12');

    expect(reels).toHaveLength(2);
    expect(reels[0]).toMatchObject({
      id: 12,
      width: 1280,
      height: 720,
      creator: 'CityCreator',
      thumbnailUrl: '/api/media/reels/12/thumbnail',
    });
    expect(reels[1]).toMatchObject({
      id: 13,
      videoUrl: 'https://cdn.pixabay.com/video/mountain-large.mp4',
      width: 1080,
      height: 1920,
      creator: 'MountainCreator',
      thumbnailUrl: '/api/media/reels/13/thumbnail',
    });
    const lowBandwidthReels = await service.searchReels('travel', '12', '1', 'low');
    expect(lowBandwidthReels[1]).toMatchObject({
      videoUrl: 'https://cdn.pixabay.com/video/mountain-small.mp4',
      width: 360,
      height: 640,
    });
    await expect(service.getReelSource('13', 'low')).resolves.toMatchObject({
      videoUrl: 'https://cdn.pixabay.com/video/mountain-small.mp4',
      width: 360,
      height: 640,
    });
    expect(providerRequest).toHaveBeenCalledTimes(1);
  });
});
