import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import * as Location from 'expo-location';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro, SkeletonBlock } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { fetchNearbyPlaces, fetchRoute, type NearbyPlace } from '../../services/api/travelApi';
import { listSavedPlaces, savePlace } from '../../services/travelStorage';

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

function distanceKm(latitude: number, longitude: number, place: NearbyPlace): number {
  const radians = (value: number) => value * Math.PI / 180;
  const earthRadius = 6371;
  const dLat = radians(place.latitude - latitude);
  const dLon = radians(place.longitude - longitude);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(latitude)) * Math.cos(radians(place.latitude)) * Math.sin(dLon / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function LiveRadarScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'LiveRadar'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const [permission, setPermission] = useState<'checking' | 'granted' | 'denied'>('checking');
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [address, setAddress] = useState<Location.LocationGeocodedAddress | null>(null);
  const [category, setCategory] = useState<(typeof categories)[number][0]>('tourist_attraction');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  async function refreshLocation() {
    setPermission('checking');
    setError(null);
    try {
      const response = await Location.requestForegroundPermissionsAsync();
      if (response.status !== 'granted') {
        setPermission('denied');
        setError('Location permission is denied. Enable it in device settings to use Live Radar.');
        return;
      }
      setPermission('granted');
      const next = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation(next);
      try {
        const addresses = await Location.reverseGeocodeAsync({
          latitude: next.coords.latitude,
          longitude: next.coords.longitude,
        });
        setAddress(addresses[0] ?? null);
      } catch {
        setAddress(null);
      }
    } catch (cause) {
      setPermission('denied');
      setError(cause instanceof Error ? cause.message : 'Location is unavailable.');
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => { void refreshLocation(); }, 0);
    void listSavedPlaces(ownerId).then(items => setSavedCount(items.length));
    return () => clearTimeout(timer);
  }, [ownerId]);

  useEffect(() => {
    if (!location) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      fetchNearbyPlaces(location.coords.latitude, location.coords.longitude, category)
        .then(items => { if (active) setPlaces(items); })
        .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Nearby places are unavailable.'); })
        .finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [location, category]);

  const orderedPlaces = useMemo(() => {
    if (!location) return places;
    return [...places].sort((left, right) =>
      distanceKm(location.coords.latitude, location.coords.longitude, left) -
      distanceKm(location.coords.latitude, location.coords.longitude, right),
    );
  }, [location, places]);

  async function saveNearby(place: NearbyPlace) {
    await savePlace(ownerId, {
      name: place.name,
      category: place.category,
      latitude: place.latitude,
      longitude: place.longitude,
      ...(place.address ? { address: place.address } : {}),
      ...(typeof place.rating === 'number' ? { rating: place.rating } : {}),
    });
    setSavedCount(value => value + 1);
  }

  async function openRoute(place: NearbyPlace) {
    if (!location) return;
    const origin = `${location.coords.latitude},${location.coords.longitude}`;
    const destination = `${place.latitude},${place.longitude}`;
    try {
      const route = await fetchRoute(origin, destination, 'driving');
      await Linking.openURL(route.mapsUrl);
    } catch {
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=driving`);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Live travel radar" title="Around you now" description="Foreground GPS, nearby verified places and navigation links." />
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
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>CURRENT POSITION · FOREGROUND ONLY</Text>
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {categories.map(([value, label]) => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)} style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: category === value ? colors.accent : colors.border, backgroundColor: category === value ? colors.accent : colors.surface, paddingHorizontal: 16, justifyContent: 'center' }}>
            <Text style={{ color: category === value ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {loading ? (
        <View style={{ gap: spacing[12] }}>{[0, 1, 2].map(value => <SkeletonBlock key={value} height={92} />)}</View>
      ) : error ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16] }}>
          <Text accessibilityRole="alert" style={{ color: colors.offline }}>{error}</Text>
        </View>
      ) : (
        <View style={{ gap: spacing[12] }}>
          {orderedPlaces.map(place => {
            const distance = location ? distanceKm(location.coords.latitude, location.coords.longitude, place) : null;
            return (
              <View key={place.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>{place.name}</Text>
                    {place.address ? <Text numberOfLines={2} style={{ color: colors.secondary, fontSize: 12 }}>{place.address}</Text> : null}
                  </View>
                  {typeof place.rating === 'number' ? <Text style={{ color: colors.accent, fontWeight: '800' }}>{place.rating.toFixed(1)}★</Text> : null}
                </View>
                {distance !== null ? <Text style={{ color: colors.secondary, fontSize: 11 }}>{distance < 1 ? `${Math.round(distance * 1000)} m away` : `${distance.toFixed(1)} km away`}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <Pressable accessibilityRole="button" onPress={() => void openRoute(place)} style={{ flex: 1, minHeight: 44, borderRadius: radii[12], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Directions</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => void saveNearby(place)} style={{ flex: 1, minHeight: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>Save offline</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
          {!loading && location && orderedPlaces.length === 0 ? (
            <Text style={{ color: colors.secondary, textAlign: 'center', padding: spacing[24] }}>No nearby places were returned for this category.</Text>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}
