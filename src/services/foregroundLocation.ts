import * as Location from 'expo-location';

export type ForegroundLocationFix =
  | { status: 'denied' }
  | { status: 'fresh'; location: Location.LocationObject }
  | { status: 'cached'; location: Location.LocationObject }
  | { status: 'unavailable'; error: string };

export async function getForegroundLocationFix(): Promise<ForegroundLocationFix> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') return { status: 'denied' };

  let lastKnown: Location.LocationObject | null = null;
  let cachedError: string | null = null;
  try {
    lastKnown = await Location.getLastKnownPositionAsync();
  } catch (cause) {
    cachedError = cause instanceof Error ? cause.message : 'The saved device position is unavailable.';
  }
  try {
    return {
      status: 'fresh',
      location: await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    };
  } catch (cause) {
    if (lastKnown) return { status: 'cached', location: lastKnown };
    return {
      status: 'unavailable',
      error: [
        cause instanceof Error ? cause.message : 'A current GPS position is unavailable.',
        cachedError ? `Saved position lookup failed: ${cachedError}` : null,
      ].filter((message): message is string => !!message).join(' '),
    };
  }
}
