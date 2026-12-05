import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { CountriesService } from './countries.service';

describe('CountriesService', () => {
  let module: TestingModule;
  let service: CountriesService;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        CountriesService,
        { provide: ConfigService, useValue: { get: jest.fn(() => 'test-api-key') } },
      ],
    }).compile();
    service = module.get(CountriesService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await module.close();
  });

  it('normalizes v5 country data and sends the backend API key', async () => {
    const responseBody = {
      success: true,
      data: {
        objects: [{
          codes: { alpha_2: 'JP', alpha_3: 'JPN' },
          names: { common: 'Japan', official: 'Japan' },
          capitals: [{ name: 'Tokyo' }],
          region: 'Asia',
          area: { kilometers: 377975 },
          coordinates: { lat: 36, lng: 138 },
          languages: [{ iso639_1: 'ja', name: 'Japanese' }],
          currencies: [{ code: 'JPY', name: 'Japanese yen', symbol: '¥' }],
          timezones: ['UTC+09:00'],
          calling_codes: ['+81'],
          borders: ['RUS'],
          flag: { url_png: 'https://example.test/jp.png', description: 'Flag of Japan' },
        }],
        meta: { total: 1 },
      },
    };
    const providerRequest = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(responseBody), { status: 200 }),
    );

    await expect(service.list()).resolves.toMatchObject([{
      cca2: 'JP',
      cca3: 'JPN',
      name: { common: 'Japan', official: 'Japan' },
      capital: ['Tokyo'],
      area: 377975,
      latlng: [36, 138],
      languages: { ja: 'Japanese' },
      currencies: { JPY: { name: 'Japanese yen', symbol: '¥' } },
      flags: { png: 'https://example.test/jp.png', alt: 'Flag of Japan' },
    }]);
    expect(providerRequest.mock.calls[0][0]).toContain('/countries/v5?');
    expect(providerRequest.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer test-api-key',
    });
  });

  it('skips records without ISO codes while keeping provider pagination aligned', async () => {
    const page = (objects: unknown[]) => ({
      success: true,
      data: { objects, meta: { total: 3 } },
    });
    const providerRequest = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(page([
        { names: { common: 'Abkhazia' }, codes: { alpha_3: '' } },
        { names: { common: 'Japan' }, codes: { alpha_3: 'JPN' } },
      ])), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(page([
        { names: { common: 'France' }, codes: { alpha_3: 'FRA' } },
      ])), { status: 200 }));

    await expect(service.list()).resolves.toMatchObject([
      { cca3: 'JPN', name: { common: 'Japan' } },
      { cca3: 'FRA', name: { common: 'France' } },
    ]);
    expect(providerRequest).toHaveBeenCalledTimes(2);
    expect(String(providerRequest.mock.calls[1][0])).toContain('offset=2');
  });

  it('rejects invalid country codes before making a provider request', async () => {
    const providerRequest = jest.spyOn(global, 'fetch');

    await expect(service.findByCode('not-a-code')).rejects.toBeInstanceOf(NotFoundException);
    expect(providerRequest).not.toHaveBeenCalled();
  });

  it('rejects invalid searches before making a provider request', async () => {
    const providerRequest = jest.spyOn(global, 'fetch');

    await expect(service.search('   ')).rejects.toBeInstanceOf(BadRequestException);
    expect(providerRequest).not.toHaveBeenCalled();
  });

  it('surfaces provider failures as a service-unavailable response', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 503 }));

    await expect(service.list()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
