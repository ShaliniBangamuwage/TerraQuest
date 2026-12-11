import { takeUnseenReels } from './reelFeedUtils';

describe('takeUnseenReels', () => {
  it('filters repeated provider IDs and video URLs across pages', () => {
    const seenIds = new Set(['already-seen']);
    const seenUrls = new Set(['https://cdn.example/old.mp4']);
    const items = [
      { providerId: 'already-seen', videoUrl: 'https://cdn.example/duplicate-id.mp4' },
      { providerId: 'same-url', videoUrl: 'https://cdn.example/old.mp4' },
      { providerId: 'new-one', videoUrl: 'https://cdn.example/new.mp4' },
      { providerId: 'new-one', videoUrl: 'https://cdn.example/new-copy.mp4' },
      { providerId: 'new-two', videoUrl: 'https://cdn.example/new.mp4' },
    ];

    expect(takeUnseenReels(items, seenIds, seenUrls)).toEqual([
      { providerId: 'new-one', videoUrl: 'https://cdn.example/new.mp4' },
    ]);
    expect(seenIds).toEqual(new Set(['already-seen', 'new-one']));
    expect(seenUrls).toEqual(new Set(['https://cdn.example/old.mp4', 'https://cdn.example/new.mp4']));
  });
});
