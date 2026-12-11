import type { ExchangeRateSnapshot } from './travelStorage';

type FrankfurterRate = { base?: unknown; date?: unknown; quote?: unknown; rate?: unknown };

export async function fetchCurrencyRates(base: string, targets: string[]): Promise<ExchangeRateSnapshot> {
  const normalizedBase = base.trim().toUpperCase();
  const normalizedTargets = Array.from(new Set(targets.map(code => code.trim().toUpperCase())))
    .filter(code => code && code !== normalizedBase);
  if (!/^[A-Z]{3}$/.test(normalizedBase) || normalizedTargets.some(code => !/^[A-Z]{3}$/.test(code))) {
    throw new Error('Currency codes must use three letters.');
  }
  if (normalizedTargets.length === 0) {
    return {
      base: normalizedBase,
      date: new Date().toISOString().slice(0, 10),
      fetchedAt: new Date().toISOString(),
      rates: {},
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const query = new URLSearchParams({ base: normalizedBase, quotes: normalizedTargets.join(',') });
    const response = await fetch(`https://api.frankfurter.dev/v2/rates?${query}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Exchange-rate service returned ${response.status}.`);
    const result: unknown = await response.json();
    if (!Array.isArray(result) || result.length === 0) {
      throw new Error('Exchange-rate service returned an invalid response.');
    }
    const validatedRates: Record<string, number> = {};
    const dates = new Set<string>();
    for (const item of result as FrankfurterRate[]) {
      if (
        item.base !== normalizedBase ||
        typeof item.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
        typeof item.quote !== 'string' ||
        typeof item.rate !== 'number' ||
        !Number.isFinite(item.rate) ||
        item.rate <= 0
      ) {
        throw new Error('Exchange-rate service returned an invalid response.');
      }
      dates.add(item.date);
      if (normalizedTargets.includes(item.quote)) validatedRates[item.quote] = item.rate;
    }
    if (dates.size !== 1) {
      throw new Error('Exchange-rate service returned inconsistent reference dates.');
    }
    for (const target of normalizedTargets) {
      if (typeof validatedRates[target] !== 'number') {
        throw new Error(`No exchange rate is available for ${target}.`);
      }
    }
    return {
      base: normalizedBase,
      date: Array.from(dates)[0]!,
      fetchedAt: new Date().toISOString(),
      rates: validatedRates,
    };
  } finally {
    clearTimeout(timeout);
  }
}
