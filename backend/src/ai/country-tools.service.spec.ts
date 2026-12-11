import { ServiceUnavailableException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { CountriesService } from '../countries/countries.service';
import { CountryToolsService } from './country-tools.service';

describe('CountryToolsService', () => {
  let module: TestingModule;
  let service: CountryToolsService;

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        CountryToolsService,
        { provide: PrismaService, useValue: {} },
        { provide: CountriesService, useValue: {} },
      ],
    }).compile();
    service = module.get(CountryToolsService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await module.close();
  });

  it('uses the Frankfurter v2 rates endpoint and maps the requested amount', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([
      { base: 'ALL', quote: 'USD', date: '2026-12-11', rate: 0.012116 },
    ]), { status: 200 }));

    await expect(service.convertCurrency(10, 'ALL', 'USD')).resolves.toEqual({
      amount: 10,
      base: 'ALL',
      date: '2026-12-11',
      rates: { USD: 0.12116 },
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://api.frankfurter.dev/v2/rates?base=ALL&quotes=USD',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('does not request the provider when converting a currency to itself', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch');

    await expect(service.convertCurrency(12, 'USD', 'USD')).resolves.toMatchObject({
      amount: 12,
      base: 'USD',
      rates: { USD: 12 },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects malformed exchange-rate responses', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([
      { base: 'ALL', quote: 'USD', date: 'invalid', rate: 0.012116 },
    ]), { status: 200 }));

    await expect(service.convertCurrency(1, 'ALL', 'USD'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
