export function preserveCachedData<T>(cachedItems: T[], refreshFailed: boolean): T[] {
  return refreshFailed ? cachedItems : [];
}
