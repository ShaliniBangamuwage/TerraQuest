export function preserveCachedData<T>(cachedItems: T[], refreshFailed: boolean): T[] {
  return refreshFailed ? cachedItems : [];
}

export function isNetworkOnline(
  isConnected: boolean | null | undefined,
  isInternetReachable: boolean | null | undefined,
): boolean {
  return isConnected === true && isInternetReachable !== false;
}

export function shouldRefreshOnReconnect(
  wasOnline: boolean | null,
  isOnline: boolean,
): boolean {
  return wasOnline === false && isOnline;
}
