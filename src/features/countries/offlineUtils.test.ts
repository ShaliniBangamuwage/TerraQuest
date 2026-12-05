import { preserveCachedData } from './offlineUtils';

describe('offline cache utilities', () => {
  it('preserves cached countries when a refresh fails', () => {
    const cached = [{ cca3: 'JPN' }];
    expect(preserveCachedData(cached, true)).toBe(cached);
  });
  it('clears stale cached results only when there was no refresh failure', () => {
    expect(preserveCachedData([{ code: 'OLD' }], false)).toEqual([]);
  });
});
