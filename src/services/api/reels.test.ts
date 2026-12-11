jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { createReelIdempotencyKey, normalizeQueuedReelEventKeys, ReelEvent } from './reels';

describe('reel event idempotency keys', () => {
  it('creates UUID v4 keys accepted by the backend DTO', () => {
    expect(createReelIdempotencyKey()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('repairs invalid legacy queue keys while preserving valid keys', () => {
    const validEvent: ReelEvent = {
      idempotencyKey: '8de7a021-1fd5-4f89-9b04-f9f5a4905c43',
      event: 'IMPRESSION',
    };
    const normalized = normalizeQueuedReelEventKeys([
      { idempotencyKey: 'legacy-id', event: 'LIKE' },
      validEvent,
    ]);

    expect(normalized[0]?.idempotencyKey).not.toBe('legacy-id');
    expect(normalized[0]?.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(normalized[1]).toBe(validEvent);
  });

  it('removes invalid legacy fields and clamps numeric watch values', () => {
    const normalized = normalizeQueuedReelEventKeys([{
      idempotencyKey: 'legacy-id',
      event: 'WATCH_PROGRESS',
      providerId: 'not-a-provider-id',
      countryCode: 'INVALID',
      countryName: 'x'.repeat(140),
      region: 'r'.repeat(80),
      category: 'c'.repeat(100),
      searchQuery: 'q'.repeat(100),
      watchDurationMs: 999999,
      completionPercentage: 140,
      feedSessionId: 'not-a-session-id',
    } as unknown as ReelEvent]);

    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toMatchObject({
      event: 'WATCH_PROGRESS',
      watchDurationMs: 120000,
      completionPercentage: 100,
    });
    expect(normalized[0]?.providerId).toBeUndefined();
    expect(normalized[0]?.countryCode).toBeUndefined();
    expect(normalized[0]?.feedSessionId).toBeUndefined();
    expect(normalized[0]?.countryName).toHaveLength(100);
  });
});
