import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import * as Location from 'expo-location';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro, SkeletonBlock } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { fetchNearbyPlaces, fetchRoute, type NearbyPlace } from '../../services/api/travelApi';
import { getForegroundLocationFix } from '../../services/foregroundLocation';
import {
  consumeSavedPlaceCleanupNotice,
  getLastKnownLocation,
  listSavedPlaces,
  removePlace,
  saveLastKnownLocation,
  savePlace,
  type SavedPlace,
} from '../../services/travelStorage';

const categories = [
  ['tourist_attraction', 'Attractions'],
  ['restaurant', 'Restaurants'],
  ['hotel', 'Hotels'],
  ['hospital', 'Hospitals'],
  ['pharmacy', 'Pharmacies'],
  ['atm', 'ATMs'],
  ['supermarket', 'Supermarkets'],
  ['gas_station', 'Fuel'],
  ['public_transport', 'Transport'],
] as const;

export function LiveRadarScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'LiveRadar'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const countryCatalogue = useAppSelector(state => state.countries.items);
  const [permission, setPermission] = useState<'checking' | 'granted' | 'denied'>('checking');
  const [location, setLocation] = useState<{
    coords: { latitude: number; longitude: number; accuracy: number | null };
    timestamp: number;
  } | null>(null);
  const [address, setAddress] = useState<{ city?: string | null; subregion?: string | null; region?: string | null; country?: string | null } | null>(null);
  const [category, setCategory] = useState<(typeof categories)[number][0]>('tourist_attraction');
  const [routeMode, setRouteMode] = useState<'walking' | 'driving'>('walking');
  const [routeSummary, setRouteSummary] = useState<string | null>(null);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [savedPlaceBookmarks, setSavedPlaceBookmarks] = useState<SavedPlace[]>([]);
  const [placeCleanupNotice, setPlaceCleanupNotice] = useState(false);

  function applyLocation(next: Location.LocationObject) {
    const saved = {
      coords: {
        latitude: next.coords.latitude,
        longitude: next.coords.longitude,
        accuracy: next.coords.accuracy,
      },
      timestamp: next.timestamp,
    };
    setLocation(saved);
    void saveLastKnownLocation(ownerId, {
      latitude: next.coords.latitude,
      longitude: next.coords.longitude,
      accuracy: next.coords.accuracy,
      timestamp: next.timestamp,
      ...(address?.city ? { city: address.city } : {}),
      ...(address?.region ? { region: address.region } : {}),
      ...(address?.country ? { country: address.country } : {}),
    }).catch(() => setError('Location is available, but its offline copy could not be saved.'));
  }

  async function refreshLocation() {
    setPermission('checking');
    setError(null);
    try {
      const fix = await getForegroundLocationFix();
      if (fix.status === 'denied') {
        setPermission('denied');
        setError('Location permission is denied. Enable it in device settings to use Live Radar.');
        return;
      }
      setPermission('granted');
      if (fix.status === 'unavailable') {
        setError(fix.error);
        return;
      }
      if (fix.status === 'cached') {
        applyLocation(fix.location);
        setError('Showing the last device position; a fresh GPS fix is not available.');
        return;
      }
      const next = fix.location;
      setLocation({
        coords: {
          latitude: next.coords.latitude,
          longitude: next.coords.longitude,
          accuracy: next.coords.accuracy,
        },
        timestamp: next.timestamp,
      });
      try {
        const addresses = await Location.reverseGeocodeAsync({
          latitude: next.coords.latitude,
          longitude: next.coords.longitude,
        });
        const result = addresses[0];
        setAddress(result ? {
          city: result.city,
          subregion: result.subregion,
          region: result.region,
          country: result.country,
        } : null);
        await saveLastKnownLocation(ownerId, {
          latitude: next.coords.latitude,
          longitude: next.coords.longitude,
          accuracy: next.coords.accuracy,
          timestamp: next.timestamp,
          ...(result?.city ? { city: result.city } : {}),
          ...(result?.region ? { region: result.region } : {}),
          ...(result?.country ? { country: result.country } : {}),
        });
      } catch {
        await saveLastKnownLocation(ownerId, {
          latitude: next.coords.latitude,
          longitude: next.coords.longitude,
          accuracy: next.coords.accuracy,
          timestamp: next.timestamp,
        });
      }
    } catch (cause) {
      setPermission('denied');
      setError(cause instanceof Error ? cause.message : 'Location is unavailable.');
    }
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void refreshLocation(); }, 0);
    void getLastKnownLocation(ownerId).then(cached => {
      if (!cached) return;
      setLocation({
        coords: { latitude: cached.latitude, longitude: cached.longitude, accuracy: cached.accuracy },
        timestamp: cached.timestamp,
      });
      setAddress({
        ...(cached.city !== undefined ? { city: cached.city } : {}),
        ...(cached.region !== undefined ? { region: cached.region } : {}),
        ...(cached.country !== undefined ? { country: cached.country } : {}),
      });
    }).catch(cause => {
      setError(cause instanceof Error ? `Last known position could not be loaded: ${cause.message}` : 'Last known position could not be loaded.');
    });
    void listSavedPlaces(ownerId).then(async items => {
      setSavedPlaceBookmarks(items);
      setSavedCount(items.length);
      setPlaceCleanupNotice(await consumeSavedPlaceCleanupNotice(ownerId));
    }).catch(cause => {
      setError(cause instanceof Error ? `Saved places could not be loaded: ${cause.message}` : 'Saved places could not be loaded.');
    });
    return () => clearTimeout(timer);
  }, [ownerId]);

  useEffect(() => {
    if (permission !== 'granted') return;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    void Location.watchPositionAsync({
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 30000,
      distanceInterval: 50,
    }, next => {
      if (!active) return;
      applyLocation(next);
    }).then(next => {
      if (active) subscription = next;
      else next.remove();
    }).catch(() => {
      if (active) setError('Continuous foreground GPS updates are unavailable; tap Refresh position to retry.');
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [permission, ownerId]);

  useEffect(() => {
    if (!location) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      setRouteSummary(null);
      fetchNearbyPlaces(location.coords.latitude, location.coords.longitude, category)
        .then(items => { if (active) setPlaces(items); })
        .catch(async () => {
          if (!active) return;
          try {
            const saved = await listSavedPlaces(ownerId);
            if (active) {
              setSavedPlaceBookmarks(saved);
              setSavedCount(saved.length);
              setPlaces([]);
              setError(saved.some(place => place.provider === 'google' && place.placeId)
                ? 'Live places are unavailable. Saved Google place IDs remain available, but provider details are not cached offline.'
                : 'Nearby live places require an internet connection and Google Places configuration.');
            }
          } catch {
            if (active) setError('Nearby places are unavailable, and saved places could not be read from local storage.');
          }
        })
        .finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [location, category, ownerId]);

  async function saveNearby(place: NearbyPlace) {
    try {
      const country = address?.country?.toLowerCase();
      const countryCode = country
        ? countryCatalogue.find(item =>
          item.name.common.toLowerCase() === country ||
          item.name.official.toLowerCase() === country,
        )?.cca3
        : undefined;
      const saved = await savePlace(ownerId, {
        provider: 'google',
        placeId: place.id,
        name: 'Saved Google place',
        category: 'saved_google_place',
        ...(countryCode ? { countryCode } : {}),
      });
      setSavedPlaceBookmarks(saved);
      setSavedCount(saved.length);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Place could not be saved offline: ${cause.message}` : 'Place could not be saved offline.');
    }
  }

  async function removeSavedPlace(placeId: string) {
    try {
      const saved = await removePlace(ownerId, placeId);
      setSavedPlaceBookmarks(saved);
      setSavedCount(saved.length);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Saved place reference could not be removed: ${cause.message}` : 'Saved place reference could not be removed.');
    }
  }

  async function openSavedPlace(place: SavedPlace) {
    if (!place.placeId) return;
    try {
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(place.placeId)}`);
    } catch (cause) {
      setError(cause instanceof Error ? `Google Maps could not be opened: ${cause.message}` : 'Google Maps could not be opened.');
    }
  }

  async function openRoute(place: NearbyPlace) {
    if (!location) return;
    const origin = `${location.coords.latitude},${location.coords.longitude}`;
    const destination = `${place.latitude},${place.longitude}`;
    try {
      const route = await fetchRoute(origin, destination, routeMode);
      setRouteSummary(`Estimated ${routeMode} route: ${route.distanceText ?? 'distance unavailable'} · ${route.durationText ?? 'time unavailable'}.`);
      await Linking.openURL(route.mapsUrl);
    } catch {
      setRouteSummary('Opening Google Maps directions. Route estimates require configured Google Routes access.');
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${routeMode}`);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Live travel radar" title="Around you now" description="Foreground GPS, nearby verified places and navigation links." />
      {placeCleanupNotice ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.offline }}>
            Older Google place snapshots were removed to comply with provider storage terms. Place IDs are kept for online refresh.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setPlaceCleanupNotice(false)} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' }}>
            <Text style={{ color: colors.accent }}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}
      {permission === 'denied' ? (
        <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Location is not active</Text>
          <Text style={{ color: colors.secondary }}>{error ?? 'Grant foreground location permission to use Live Radar.'}</Text>
          <Pressable accessibilityRole="button" onPress={() => void refreshLocation()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry permission</Text>
          </Pressable>
        </View>
      ) : null}
      {location ? (
        <View style={{ borderRadius: radii[20], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>
            {now - location.timestamp > 5 * 60 * 1000 ? 'LAST KNOWN POSITION · FOREGROUND ONLY' : 'CURRENT POSITION · FOREGROUND ONLY'}
          </Text>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>
            {address?.city ?? address?.subregion ?? address?.region ?? address?.country ?? 'Location detected'}
          </Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>
            {location.coords.latitude.toFixed(5)}, {location.coords.longitude.toFixed(5)} · accuracy {Math.round(location.coords.accuracy ?? 0)} m
          </Text>
          <Text style={{ color: colors.secondary, fontSize: 11 }}>
            Updated {new Date(location.timestamp).toLocaleString()} · saved places {savedCount}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void refreshLocation()} style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Refresh position</Text>
          </Pressable>
        </View>
      ) : permission === 'checking' ? (
        <View style={{ height: 140, borderRadius: radii[20], backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator accessibilityLabel="Checking location" color={colors.accent} />
        </View>
      ) : null}
      {savedPlaceBookmarks.some(place => place.provider === 'google' && place.placeId) ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[8] }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Saved Google place references</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>Google Place IDs can be saved offline. Place names, addresses and ratings are refreshed from Google and are not stored in this app.</Text>
          {savedPlaceBookmarks.filter(place => place.provider === 'google' && place.placeId).map((place, index) => (
            <View key={place.id} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ color: colors.secondary, flex: 1 }}>
                Place reference {index + 1}{place.countryCode ? ` · ${place.countryCode}` : ''} · details refresh when online
              </Text>
              <Pressable accessibilityRole="button" onPress={() => void openSavedPlace(place)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Open</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void removeSavedPlace(place.id)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.error }}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {categories.map(([value, label]) => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)} style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: category === value ? colors.accent : colors.border, backgroundColor: category === value ? colors.accent : colors.surface, paddingHorizontal: 16, justifyContent: 'center' }}>
            <Text style={{ color: category === value ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['walking', 'driving'] as const).map(mode => (
          <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: routeMode === mode }} onPress={() => setRouteMode(mode)} style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: routeMode === mode ? colors.accent : colors.border, paddingHorizontal: 16, justifyContent: 'center' }}>
            <Text style={{ color: routeMode === mode ? colors.accent : colors.secondary, fontWeight: '700', textTransform: 'capitalize' }}>{mode} route</Text>
          </Pressable>
        ))}
      </View>
      {routeSummary ? <Text style={{ color: colors.secondary }}>{routeSummary}</Text> : null}
      {error ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16] }}>
          <Text accessibilityRole="alert" style={{ color: colors.offline }}>{error}</Text>
        </View>
      ) : null}
      {loading ? (
        <View style={{ gap: spacing[12] }}>{[0, 1, 2].map(value => <SkeletonBlock key={value} height={92} />)}</View>
      ) : (
        <View style={{ gap: spacing[12] }}>
          {places.length > 0 ? <Text style={{ color: colors.secondary, fontSize: 11, textAlign: 'right' }}>Google Maps</Text> : null}
          {places.map(place => {
            return (
              <View key={place.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>{place.name}</Text>
                    {place.address ? <Text numberOfLines={2} style={{ color: colors.secondary, fontSize: 12 }}>{place.address}</Text> : null}
                  </View>
                  {typeof place.rating === 'number' ? <Text style={{ color: colors.accent, fontWeight: '800' }}>{place.rating.toFixed(1)}★</Text> : null}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <Pressable accessibilityRole="button" onPress={() => void openRoute(place)} style={{ flex: 1, minHeight: 44, borderRadius: radii[12], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Directions</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => void saveNearby(place)} style={{ flex: 1, minHeight: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>Save reference</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
          {!loading && location && places.length === 0 ? (
            <Text style={{ color: colors.secondary, textAlign: 'center', padding: spacing[24] }}>No nearby places were returned for this category.</Text>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}
