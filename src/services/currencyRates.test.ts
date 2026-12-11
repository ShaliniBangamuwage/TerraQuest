import { fetchCurrencyRates } from './currencyRates';

describe('currency reference rates', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('validates and maps requested currencies from the public reference service', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{ base: 'USD', date: '2026-12-10', quote: 'EUR', rate: 0.92 }],
    } as Response);

    const snapshot = await fetchCurrencyRates('usd', ['eur']);

    expect(fetch).toHaveBeenCalledWith(
      'https://api.frankfurter.dev/v2/rates?base=USD&quotes=EUR',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(snapshot).toMatchObject({ base: 'USD', date: '2026-12-10', rates: { EUR: 0.92 } });
  });

  it('rejects invalid provider data and malformed currency codes', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{ base: 'USD', date: '2026-12-10', quote: 'EUR', rate: 'unknown' }],
    } as Response);
    await expect(fetchCurrencyRates('USD', ['EUR'])).rejects.toThrow('Exchange-rate service returned an invalid response.');
    await expect(fetchCurrencyRates('US', ['EUR'])).rejects.toThrow('Currency codes must use three letters.');
  });
});
