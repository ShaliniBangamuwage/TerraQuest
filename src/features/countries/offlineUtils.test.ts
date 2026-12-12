import { isNetworkOnline, preserveCachedData, shouldRefreshOnReconnect } from './offlineUtils';

describe('offline cache utilities', () => {
  it('preserves cached countries when a refresh fails', () => {
    const cached = [{ cca3: 'JPN' }];
    expect(preserveCachedData(cached, true)).toBe(cached);
  });
  it('clears stale cached results only when there was no refresh failure', () => {
    expect(preserveCachedData([{ code: 'OLD' }], false)).toEqual([]);
  });
  it('treats a connected network without internet reachability as offline', () => {
    expect(isNetworkOnline(true, false)).toBe(false);
    expect(isNetworkOnline(true, null)).toBe(true);
    expect(isNetworkOnline(false, true)).toBe(false);
  });
  it('refreshes only on an offline-to-online transition', () => {
    expect(shouldRefreshOnReconnect(false, true)).toBe(true);
    expect(shouldRefreshOnReconnect(true, true)).toBe(false);
    expect(shouldRefreshOnReconnect(null, true)).toBe(false);
  });
});
