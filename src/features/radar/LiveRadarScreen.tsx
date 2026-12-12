import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import * as Location from 'expo-location';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro, SkeletonBlock } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { ApiResponseError } from '../../services/api/backendApi';
import { fetchNearbyPlaces, fetchRoute, reverseGeocodeLocation, type NearbyPlace } from '../../services/api/travelApi';
import { getForegroundLocationFix } from '../../services/foregroundLocation';
import { formatDistance, getDistanceMeters } from './radarUtils';
import {
  consumeSavedPlaceCleanupNotice,
  getNearbyPlacesSnapshot,
  getLastKnownLocation,
  listSavedPlaces,
  removePlace,
  saveNearbyPlacesSnapshot,
  saveLastKnownLocation,
  savePlace,
  type SavedPlace,
} from '../../services/travelStorage';

type RadarLocation = {
  coords: { latitude: number; longitude: number; accuracy: number | null };
  timestamp: number;
};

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
  const isFocused = useIsFocused();
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const countryCatalogue = useAppSelector(state => state.countries.items);
  const [permission, setPermission] = useState<'checking' | 'granted' | 'denied' | 'unavailable'>('checking');
  const [location, setLocation] = useState<RadarLocation | null>(null);
  const [nearbyLocation, setNearbyLocation] = useState<RadarLocation | null>(null);
  const [address, setAddress] = useState<{ city?: string | null; subregion?: string | null; region?: string | null; country?: string | null } | null>(null);
  const [addressUnavailable, setAddressUnavailable] = useState(false);
  const [category, setCategory] = useState<(typeof categories)[number][0]>('tourist_attraction');
  const [routeMode, setRouteMode] = useState<'walking' | 'driving'>('walking');
  const [routeSummary, setRouteSummary] = useState<string | null>(null);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [placesUpdatedAt, setPlacesUpdatedAt] = useState<string | null>(null);
  const [showingCachedPlaces, setShowingCachedPlaces] = useState(false);
  const [providerUnavailable, setProviderUnavailable] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [savedPlaceBookmarks, setSavedPlaceBookmarks] = useState<SavedPlace[]>([]);
  const [placeCleanupNotice, setPlaceCleanupNotice] = useState(false);
  const addressRef = useRef(address);
  const geocodeSequenceRef = useRef(0);
  const locationWriteRef = useRef<Promise<void>>(Promise.resolve());
  const latestLocationTimestampRef = useRef(0);
  const nearbyCenterRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const geocodeCenterRef = useRef<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    addressRef.current = address;
  }, [address]);

  const persistLocation = useCallback((
    next: Location.LocationObject,
    locationAddress: typeof addressRef.current,
  ) => {
    const snapshot = {
      latitude: next.coords.latitude,
      longitude: next.coords.longitude,
      accuracy: next.coords.accuracy,
      timestamp: next.timestamp,
      ...(locationAddress?.city ? { city: locationAddress.city } : {}),
      ...(locationAddress?.region ? { region: locationAddress.region } : {}),
      ...(locationAddress?.country ? { country: locationAddress.country } : {}),
    };
    locationWriteRef.current = locationWriteRef.current
      .catch(() => undefined)
      .then(() => saveLastKnownLocation(ownerId, snapshot))
      .catch(() => setError('Location is available, but its offline copy could not be saved.'));
  }, [ownerId]);

  const applyLocation = useCallback((next: Location.LocationObject, reverseGeocode = false) => {
    if (next.timestamp < latestLocationTimestampRef.current) return;
    latestLocationTimestampRef.current = next.timestamp;
    const saved = {
      coords: {
        latitude: next.coords.latitude,
        longitude: next.coords.longitude,
        accuracy: next.coords.accuracy,
      },
      timestamp: next.timestamp,
    };
    setLocation(saved);
    const lastNearbyCenter = nearbyCenterRef.current;
    const nearbyMovement = lastNearbyCenter
      ? getDistanceMeters(lastNearbyCenter, saved.coords)
      : null;
    if (
      nearbyMovement === null ||
      nearbyMovement >= 100
    ) {
      nearbyCenterRef.current = saved.coords;
      setNearbyLocation(saved);
    }
    const lastGeocodeCenter = geocodeCenterRef.current;
    const geocodeMovement = lastGeocodeCenter
      ? getDistanceMeters(lastGeocodeCenter, saved.coords)
      : null;
    const shouldReverseGeocode = reverseGeocode && (
      geocodeMovement === null ||
      geocodeMovement >= 250
    );
    const sequence = shouldReverseGeocode
      ? ++geocodeSequenceRef.current
      : geocodeSequenceRef.current;
    if (shouldReverseGeocode) {
      geocodeCenterRef.current = saved.coords;
      addressRef.current = null;
      setAddress(null);
      setAddressUnavailable(false);
    }
    persistLocation(next, shouldReverseGeocode ? null : addressRef.current);
    if (!shouldReverseGeocode) return;
    if (Platform.OS === 'web') {
      void reverseGeocodeLocation(next.coords.latitude, next.coords.longitude).then(nextAddress => {
        if (sequence !== geocodeSequenceRef.current) return;
        addressRef.current = nextAddress;
        setAddress(nextAddress);
        setAddressUnavailable(!nextAddress || !Object.values(nextAddress).some(Boolean));
        persistLocation(next, nextAddress);
      }).catch(() => {
        if (sequence === geocodeSequenceRef.current) setAddressUnavailable(true);
      });
      return;
    }
    void Location.reverseGeocodeAsync({
      latitude: next.coords.latitude,
      longitude: next.coords.longitude,
    }).then(addresses => {
      if (sequence !== geocodeSequenceRef.current) return;
      const result = addresses[0];
      const nextAddress = result ? {
        city: result.city,
        subregion: result.subregion,
        region: result.region,
        country: result.country,
      } : null;
      addressRef.current = nextAddress;
      setAddress(nextAddress);
      setAddressUnavailable(!nextAddress || !Object.values(nextAddress).some(Boolean));
      persistLocation(next, nextAddress);
    }).catch(() => {
      if (sequence === geocodeSequenceRef.current) setAddressUnavailable(true);
    });
  }, [persistLocation]);

  const refreshLocation = useCallback(async () => {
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
      applyLocation(next, true);
    } catch (cause) {
      let denied = false;
      try {
        denied = (await Location.getForegroundPermissionsAsync()).status === 'denied';
      } catch {
        // A permission lookup failure is not proof that the user denied access.
      }
      setPermission(denied ? 'denied' : 'unavailable');
      setError(denied
        ? 'Location permission is denied. Enable it in device settings to use Live Radar.'
        : cause instanceof Error ? `Location is temporarily unavailable: ${cause.message}` : 'Location is temporarily unavailable.');
    }
  }, [applyLocation]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void refreshLocation(); }, 0);
    void getLastKnownLocation(ownerId).then(cached => {
      if (!cached || cached.timestamp <= latestLocationTimestampRef.current) return;
      latestLocationTimestampRef.current = cached.timestamp;
      const cachedAddress = {
        ...(cached.city !== undefined ? { city: cached.city } : {}),
        ...(cached.region !== undefined ? { region: cached.region } : {}),
        ...(cached.country !== undefined ? { country: cached.country } : {}),
      };
      const cachedLocation = {
        coords: { latitude: cached.latitude, longitude: cached.longitude, accuracy: cached.accuracy },
        timestamp: cached.timestamp,
      };
      nearbyCenterRef.current = cachedLocation.coords;
      if (Object.values(cachedAddress).some(Boolean)) geocodeCenterRef.current = cachedLocation.coords;
      addressRef.current = cachedAddress;
      setLocation(cachedLocation);
      setNearbyLocation(cachedLocation);
      setAddress(cachedAddress);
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
  }, [ownerId, refreshLocation]);

  useEffect(() => {
    if (permission !== 'granted' || !isFocused) return;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    void Location.watchPositionAsync({
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 30000,
      distanceInterval: 50,
    }, next => {
      if (!active) return;
      applyLocation(next, true);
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
  }, [permission, ownerId, isFocused, applyLocation]);

  useEffect(() => {
    if (!nearbyLocation) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      setProviderUnavailable(false);
      setRouteSummary(null);
      void (async () => {
        try {
          const items = await fetchNearbyPlaces(
            nearbyLocation.coords.latitude,
            nearbyLocation.coords.longitude,
            category,
            controller.signal,
          );
          if (!active) return;
          const fetchedAt = new Date().toISOString();
          setPlaces(items);
          setPlacesUpdatedAt(items.length > 0 ? fetchedAt : null);
          setShowingCachedPlaces(false);
          setError(null);
          setProviderUnavailable(false);
          try {
            await saveNearbyPlacesSnapshot(ownerId, {
              category,
              latitude: nearbyLocation.coords.latitude,
              longitude: nearbyLocation.coords.longitude,
              fetchedAt,
              places: items,
            });
          } catch (storageError) {
            if (active) {
              const details = storageError instanceof Error ? ` ${storageError.message}` : '';
              setError(`Nearby places loaded, but the offline copy could not be saved.${details}`);
            }
          }
        } catch (cause) {
          if (!active || controller.signal.aborted) return;
          try {
            const cached = await getNearbyPlacesSnapshot(
              ownerId,
              category,
              nearbyLocation.coords.latitude,
              nearbyLocation.coords.longitude,
            );
            if (!active) return;
            if (cached?.places.length) {
              setPlaces(cached.places);
              setPlacesUpdatedAt(cached.fetchedAt);
              setShowingCachedPlaces(true);
              setError(`Live nearby providers are unavailable. Showing cached OpenStreetMap results from ${new Date(cached.fetchedAt).toLocaleString()}.`);
            } else {
              setPlaces([]);
              setPlacesUpdatedAt(null);
              setShowingCachedPlaces(false);
              setError(cause instanceof ApiResponseError && cause.status === 401
                ? 'Your account session has expired. Sign in again to search for nearby places.'
                : cause instanceof ApiResponseError && cause.status === 429
                  ? 'Nearby search is rate limited. Wait briefly, then retry or search OpenStreetMap directly.'
                  : `Nearby providers are unavailable and no cached results are available for this location. ${cause instanceof Error ? cause.message : 'Request failed.'}`);
            }
          } catch (storageError) {
            if (active) {
              const details = storageError instanceof Error ? ` ${storageError.message}` : '';
              setError(`Nearby providers are unavailable, and cached results could not be loaded.${details}`);
            }
          }
          setProviderUnavailable(true);
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [nearbyLocation, category, ownerId, retryNonce]);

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
        provider: 'osm',
        placeId: place.id,
        name: place.name,
        category: place.category,
        ...(place.address ? { address: place.address } : {}),
        latitude: place.latitude,
        longitude: place.longitude,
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

  async function searchNearbyOnOpenStreetMap() {
    if (!nearbyLocation) return;
    const label = categories.find(([value]) => value === category)?.[1] ?? 'Places';
    const query = encodeURIComponent(
      `${label} near ${nearbyLocation.coords.latitude}, ${nearbyLocation.coords.longitude}`,
    );
    try {
      await Linking.openURL(`https://www.openstreetmap.org/search?query=${query}`);
    } catch (cause) {
      setError(cause instanceof Error
        ? `OpenStreetMap search could not be opened: ${cause.message}`
        : 'OpenStreetMap search could not be opened.');
    }
  }

  async function openSavedPlace(place: SavedPlace) {
    if (!place.latitude || !place.longitude) return;
    try {
      await Linking.openURL(`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`);
    } catch (cause) {
      setError(cause instanceof Error ? `OpenStreetMap could not be opened: ${cause.message}` : 'OpenStreetMap could not be opened.');
    }
  }

  async function openRoute(place: NearbyPlace) {
    if (!location) return;
    const origin = `${location.coords.latitude},${location.coords.longitude}`;
    const destination = `${place.latitude},${place.longitude}`;
    let mapsUrl: string;
    try {
      const route = await fetchRoute(origin, destination, routeMode);
      setRouteSummary(`Estimated ${routeMode} route: ${route.distanceText ?? 'distance unavailable'} · ${route.durationText ?? 'time unavailable'}.`);
      mapsUrl = route.mapsUrl;
    } catch {
      setRouteSummary('Opening external directions. Live OSRM route estimates are unavailable.');
      mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${routeMode}`;
    }
    try {
      await Linking.openURL(mapsUrl);
    } catch (cause) {
      setError(cause instanceof Error
        ? `Directions could not be opened: ${cause.message}`
        : 'Directions could not be opened.');
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Live travel radar" title="Around you now" description="Foreground GPS, nearby verified places and navigation links." />
      {placeCleanupNotice ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.offline }}>
            Older place snapshots were removed. OpenStreetMap place references are kept for online refresh.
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
      {(permission === 'unavailable' || permission === 'granted') && !location ? (
        <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>
            {permission === 'granted' ? 'GPS position unavailable' : 'Location is temporarily unavailable'}
          </Text>
          <Text style={{ color: colors.secondary }}>
            {permission === 'granted'
              ? 'Location permission is granted, but a fresh GPS fix is not available. Check device location services and retry.'
              : 'Check that device location services are enabled, then retry.'}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void refreshLocation()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry location</Text>
          </Pressable>
        </View>
      ) : null}
      {location ? (
        <View style={{ borderRadius: radii[20], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>
            {now - location.timestamp > 5 * 60 * 1000 ? 'LAST KNOWN POSITION · FOREGROUND ONLY' : 'CURRENT POSITION · FOREGROUND ONLY'}
          </Text>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>
            {[address?.city ?? address?.subregion ?? address?.region, address?.country].filter(Boolean).join(', ') || 'Location detected'}
          </Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>
            {location.coords.latitude.toFixed(5)}, {location.coords.longitude.toFixed(5)} · accuracy {Math.round(location.coords.accuracy ?? 0)} m
          </Text>
          {addressUnavailable ? (
            <Text style={{ color: colors.secondary, fontSize: 11 }}>City and country are unavailable; GPS coordinates remain available.</Text>
          ) : null}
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
      {savedPlaceBookmarks.some(place => place.provider === 'osm' && place.placeId) ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[8] }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Saved OpenStreetMap place references</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>OpenStreetMap place references can be saved offline. Live details refresh only when a provider is available.</Text>
          {savedPlaceBookmarks.filter(place => place.provider === 'osm' && place.placeId).map((place, index) => (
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
          {providerUnavailable ? (
            <View style={{ flexDirection: 'row', gap: spacing[8], marginTop: spacing[12] }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setRetryNonce(value => value + 1)}
                style={{ minHeight: 44, borderRadius: radii[12], backgroundColor: colors.accent, paddingHorizontal: spacing[16], alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void searchNearbyOnOpenStreetMap()}
                style={{ minHeight: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing[16], alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>Search OpenStreetMap</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
      {loading ? (
        <View style={{ gap: spacing[12] }}>{[0, 1, 2].map(value => <SkeletonBlock key={value} height={92} />)}</View>
      ) : (
        <View style={{ gap: spacing[12] }}>
          {places.length > 0 ? (
            <Text style={{ color: colors.secondary, fontSize: 11, textAlign: 'right' }}>
              {showingCachedPlaces ? 'Cached results' : 'Last updated'} · {placesUpdatedAt ? new Date(placesUpdatedAt).toLocaleString() : ''} · © OpenStreetMap contributors
            </Text>
          ) : null}
          {places.map(place => {
            const distance = location ? getDistanceMeters(location.coords, {
              latitude: place.latitude,
              longitude: place.longitude,
            }) : null;
            return (
              <View key={place.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>{place.name}</Text>
                    {place.address ? <Text numberOfLines={2} style={{ color: colors.secondary, fontSize: 12 }}>{place.address}</Text> : null}
                    <Text style={{ color: colors.secondary, fontSize: 12 }}>
                      {distance === null ? 'Distance unavailable' : formatDistance(distance)}
                    </Text>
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
          {!loading && !error && location && places.length === 0 ? (
            <Text style={{ color: colors.secondary, textAlign: 'center', padding: spacing[24] }}>No nearby places were returned for this category.</Text>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}
