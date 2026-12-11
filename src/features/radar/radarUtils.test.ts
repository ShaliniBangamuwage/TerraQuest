import { formatDistance, getDistanceMeters } from './radarUtils';

describe('getDistanceMeters', () => {
  it('calculates a local great-circle distance', () => {
    expect(
      getDistanceMeters(
        { latitude: 0, longitude: 0 },
        { latitude: 0, longitude: 1 },
      ),
    ).toBeCloseTo(111_195, -1);
  });

  it('returns zero for the same point and rejects invalid coordinates', () => {
    expect(
      getDistanceMeters(
        { latitude: 51.5, longitude: -0.1 },
        { latitude: 51.5, longitude: -0.1 },
      ),
    ).toBe(0);
    expect(
      getDistanceMeters(
        { latitude: 91, longitude: 0 },
        { latitude: 0, longitude: 0 },
      ),
    ).toBeNull();
  });
});

describe('formatDistance', () => {
  it('formats nearby distances in meters and longer distances in kilometers', () => {
    expect(formatDistance(437)).toBe('440 m away');
    expect(formatDistance(1_250)).toBe('1.3 km away');
  });
});
