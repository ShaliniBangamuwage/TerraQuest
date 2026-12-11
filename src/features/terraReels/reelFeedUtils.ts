export type ReelIdentity = { providerId: string; videoUrl: string };

export function takeUnseenReels<T extends ReelIdentity>(
  items: T[],
  seenProviderIds: Set<string>,
  seenVideoUrls: Set<string>,
): T[] {
  const unique: T[] = [];
  for (const item of items) {
    if (seenProviderIds.has(item.providerId) || seenVideoUrls.has(item.videoUrl)) continue;
    seenProviderIds.add(item.providerId);
    seenVideoUrls.add(item.videoUrl);
    unique.push(item);
  }
  return unique;
}
