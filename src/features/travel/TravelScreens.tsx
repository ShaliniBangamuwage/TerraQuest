import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import {
  deleteDestinationPack,
  deleteTrip,
  listDestinationPacks,
  listSavedPlaces,
  listTrips,
  saveDestinationPack,
  saveTrip,
  type DestinationPack,
  type Trip,
} from '../../services/travelStorage';

type TripProps = NativeStackScreenProps<RootStackParamList, 'TripPlanner'>;
type PackProps = NativeStackScreenProps<RootStackParamList, 'OfflinePacks'>;

export function TripPlannerScreen({ navigation }: TripProps) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const countries = useAppSelector(state => state.countries.items);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listTrips(ownerId).then(setTrips);
  }, [ownerId]);

  async function createTrip() {
    if (!name.trim() || !startDate || !endDate) {
      setError('Name, start date and end date are required.');
      return;
    }
    if (endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }
    const countryCodes = countryCode
      ? countryCode.split(',').map(code => code.trim().toUpperCase()).filter(code => /^[A-Z]{3}$/.test(code))
      : countries.slice(0, 1).map(country => country.cca3);
    const trip: Trip = {
      id: '',
      name: name.trim(),
      countryCodes,
      startDate,
      endDate,
      travellers: 1,
      budget: Number(budget) || 0,
      currency: 'USD',
      accommodation: '',
      transport: '',
      notes,
      activities: [],
      savedPlaceIds: [],
      updatedAt: new Date().toISOString(),
    };
    try {
      setTrips(await saveTrip(ownerId, trip));
      setName('');
      setCountryCode('');
      setStartDate('');
      setEndDate('');
      setBudget('');
      setNotes('');
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The trip could not be saved.');
    }
  }

  async function removeTrip(tripId: string) {
    setTrips(await deleteTrip(ownerId, tripId));
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Intelligent trip planner" title="Your expeditions" description="Create offline trips and keep a clear day-by-day plan." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>Create trip</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Trip name" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={countryCode} onChangeText={setCountryCode} placeholder="Country codes, comma separated (for example JPN, KOR)" placeholderTextColor={colors.secondary} autoCapitalize="characters" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={startDate} onChangeText={setStartDate} placeholder="Start YYYY-MM-DD" placeholderTextColor={colors.secondary} style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
          <TextInput value={endDate} onChangeText={setEndDate} placeholder="End YYYY-MM-DD" placeholderTextColor={colors.secondary} style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        </View>
        <TextInput value={budget} onChangeText={setBudget} placeholder="Travel budget (USD)" placeholderTextColor={colors.secondary} keyboardType="decimal-pad" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={notes} onChangeText={setNotes} placeholder="Travel notes" placeholderTextColor={colors.secondary} multiline style={{ minHeight: 90, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14, paddingTop: 12 }} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void createTrip()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Save trip offline</Text>
        </Pressable>
      </View>
      <View style={{ gap: spacing[12] }}>
        {trips.map(trip => (
          <View key={trip.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{trip.name}</Text>
            <Text style={{ color: colors.secondary }}>{trip.startDate} → {trip.endDate}</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>{trip.countryCodes.join(' · ') || 'No country selected'} · {trip.budget} {trip.currency}</Text>
            {trip.notes ? <Text style={{ color: colors.secondary }}>{trip.notes}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => void removeTrip(trip.id)} style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' }}>
              <Text style={{ color: colors.error }}>Delete trip</Text>
            </Pressable>
          </View>
        ))}
        {trips.length === 0 ? (
          <View style={{ minHeight: 150, borderRadius: radii[16], backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', padding: spacing[20] }}>
            <Text style={{ color: colors.secondary, textAlign: 'center' }}>No saved trips yet. Your first offline plan can start above.</Text>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function OfflinePacksScreen({ navigation }: PackProps) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const countries = useAppSelector(state => state.countries.items);
  const [packs, setPacks] = useState<DestinationPack[]>([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    void listDestinationPacks(ownerId).then(setPacks);
  }, [ownerId]);

  async function downloadPack() {
    const country = countries.find(item => item.cca3 === selectedCode);
    if (!country) return;
    setProgress(`Preparing ${country.name.common} pack…`);
    const now = new Date();
    const trips = await listTrips(ownerId);
    const savedPlaces = await listSavedPlaces(ownerId);
    const pack: DestinationPack = {
      countryCode: country.cca3,
      countrySnapshot: country,
      savedPlaces: savedPlaces.filter(place => place.address?.toLowerCase().includes(country.name.common.toLowerCase())),
      itinerary: trips.filter(trip => trip.countryCodes.includes(country.cca3)),
      exchangeRates: {},
      phrases: [
        { category: 'Emergency', source: 'Hello', translated: 'Offline phrase pack pending verified translation' },
        { category: 'Emergency', source: 'I need help', translated: 'Offline phrase pack pending verified translation' },
      ],
      emergencyContacts: [],
      culturalNotes: [`Travel context for ${country.name.common} is available only from verified country data in this pack.`],
      downloadedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };
    setProgress('Finalizing destination pack…');
    setPacks(await saveDestinationPack(ownerId, pack));
    setProgress(null);
  }

  async function removePack(code: string) {
    setPacks(await deleteDestinationPack(ownerId, code));
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Offline expedition mode" title="Destination packs" description="Bundle verified country data, trips, places and saved travel notes." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Download a country pack</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {countries.slice(0, 60).map(country => (
            <Pressable key={country.cca3} accessibilityRole="button" accessibilityState={{ selected: selectedCode === country.cca3 }} onPress={() => setSelectedCode(country.cca3)} style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: selectedCode === country.cca3 ? colors.accent : colors.border, backgroundColor: selectedCode === country.cca3 ? colors.accent : colors.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
              <Text style={{ color: selectedCode === country.cca3 ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>{country.name.common}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {progress ? <Text style={{ color: colors.accent }}>{progress}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!selectedCode || !!progress} onPress={() => void downloadPack()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, opacity: selectedCode && !progress ? 1 : 0.5, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Download pack</Text>
        </Pressable>
      </View>
      <View style={{ gap: spacing[12] }}>
        {packs.map(pack => (
          <View key={pack.countryCode} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{pack.countryCode} destination pack</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>Downloaded {new Date(pack.downloadedAt).toLocaleString()}</Text>
            <Text style={{ color: new Date(pack.expiresAt) > new Date() ? colors.success : colors.error, fontSize: 12 }}>
              {new Date(pack.expiresAt) > new Date() ? `Fresh until ${new Date(pack.expiresAt).toLocaleDateString()}` : 'Pack expired'}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void removePack(pack.countryCode)} style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' }}>
              <Text style={{ color: colors.error }}>Delete pack</Text>
            </Pressable>
          </View>
        ))}
        {packs.length === 0 ? <Text style={{ color: colors.secondary, textAlign: 'center', padding: spacing[24] }}>No destination packs downloaded.</Text> : null}
      </View>
    </ScrollView>
  );
}
