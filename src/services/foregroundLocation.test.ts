import * as Location from 'expo-location';
import { getForegroundLocationFix } from './foregroundLocation';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  PermissionStatus: { DENIED: 'denied', GRANTED: 'granted' },
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const position = {
  coords: {
    latitude: 35.6762,
    longitude: 139.6503,
    altitude: null,
    accuracy: 10,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 1_800_000_000_000,
  mocked: false,
} satisfies Location.LocationObject;

describe('foreground location', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not request coordinates when foreground permission is denied', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      status: Location.PermissionStatus.DENIED,
      granted: false,
      expires: 'never',
      canAskAgain: true,
    });

    await expect(getForegroundLocationFix()).resolves.toEqual({ status: 'denied' });
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('returns a fresh GPS fix without requiring an internet service', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      status: Location.PermissionStatus.GRANTED,
      granted: true,
      expires: 'never',
      canAskAgain: true,
    });
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(position);

    await expect(getForegroundLocationFix()).resolves.toEqual({ status: 'fresh', location: position });
  });

  it('uses the last device fix when a fresh foreground fix is unavailable', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      status: Location.PermissionStatus.GRANTED,
      granted: true,
      expires: 'never',
      canAskAgain: true,
    });
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
    jest.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error('GPS fix unavailable'));

    await expect(getForegroundLocationFix()).resolves.toEqual({ status: 'cached', location: position });
  });
});
