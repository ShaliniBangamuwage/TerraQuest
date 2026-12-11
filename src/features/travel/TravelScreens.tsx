import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { offlineTravelPhrases } from '../../services/offlinePhrases';
import {
  deleteDestinationPack,
  deleteTrip,
  getExchangeRateSnapshot,
  listEmergencyContacts,
  listDestinationPacks,
  listSavedPlaces,
  listTrips,
  saveDestinationPack,
  saveTrip,
  type EmergencyContactRecord,
  type DestinationPack,
  type ExchangeRateSnapshot,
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
  const [currency, setCurrency] = useState('USD');
  const [travellers, setTravellers] = useState('1');
  const [accommodation, setAccommodation] = useState('');
  const [transport, setTransport] = useState('');
  const [notes, setNotes] = useState('');
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [activityTitle, setActivityTitle] = useState('');
  const [activityDay, setActivityDay] = useState('1');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listTrips(ownerId).then(setTrips).catch(cause => {
      setError(cause instanceof Error ? `Saved trips could not be loaded: ${cause.message}` : 'Saved trips could not be loaded.');
    });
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
    const travellerCount = Number(travellers);
    if (!Number.isInteger(travellerCount) || travellerCount < 1 || travellerCount > 100) {
      setError('Travellers must be a whole number from 1 to 100.');
      return;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Use a three-letter currency code.');
      return;
    }
    const budgetAmount = Number(budget);
    if (!Number.isFinite(budgetAmount) || budgetAmount < 0) {
      setError('Budget must be a non-negative amount.');
      return;
    }
    const countryCodes = countryCode
      ? countryCode.split(',').map(code => code.trim().toUpperCase()).filter(code => /^[A-Z]{3}$/.test(code))
      : countries.slice(0, 1).map(country => country.cca3);
    const existingTrip = trips.find(item => item.id === editingTripId);
    const trip: Trip = {
      ...(existingTrip ?? {}),
      id: existingTrip?.id ?? '',
      ...(existingTrip?.remoteId ? { remoteId: existingTrip.remoteId } : {}),
      name: name.trim(),
      countryCodes,
      startDate,
      endDate,
      travellers: travellerCount,
      budget: budgetAmount,
      currency,
      accommodation,
      transport,
      notes,
      activities: existingTrip?.activities ?? [],
      savedPlaceIds: existingTrip?.savedPlaceIds ?? [],
      updatedAt: new Date().toISOString(),
    };
    try {
      setTrips(await saveTrip(ownerId, trip));
      setName('');
      setCountryCode('');
      setStartDate('');
      setEndDate('');
      setBudget('');
      setCurrency('USD');
      setTravellers('1');
      setAccommodation('');
      setTransport('');
      setNotes('');
      setEditingTripId(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The trip could not be saved.');
    }
  }

  async function removeTrip(tripId: string) {
    try {
      setTrips(await deleteTrip(ownerId, tripId));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Trip could not be deleted: ${cause.message}` : 'Trip could not be deleted.');
    }
  }

  function startEditing(trip: Trip) {
    setEditingTripId(trip.id);
    setName(trip.name);
    setCountryCode(trip.countryCodes.join(','));
    setStartDate(trip.startDate);
    setEndDate(trip.endDate);
    setBudget(String(trip.budget));
    setCurrency(trip.currency);
    setTravellers(String(trip.travellers));
    setAccommodation(trip.accommodation);
    setTransport(trip.transport);
    setNotes(trip.notes);
  }

  function cancelEditing() {
    setEditingTripId(null);
    setName('');
    setCountryCode('');
    setStartDate('');
    setEndDate('');
    setBudget('');
    setCurrency('USD');
    setTravellers('1');
    setAccommodation('');
    setTransport('');
    setNotes('');
  }

  async function updateActivities(tripId: string, updater: (trip: Trip) => Trip) {
    const trip = trips.find(item => item.id === tripId);
    if (!trip) return;
    try {
      setTrips(await saveTrip(ownerId, updater(trip)));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? `Itinerary could not be updated: ${cause.message}` : 'Itinerary could not be updated.');
    }
  }

  async function addActivity(tripId: string) {
    const day = Math.max(1, Number(activityDay) || 1);
    if (!activityTitle.trim()) return;
    await updateActivities(tripId, trip => ({
      ...trip,
      activities: [
        ...trip.activities,
        { id: `${Date.now()}-${trip.activities.length}`, day, title: activityTitle.trim(), completed: false },
      ],
    }));
    setActivityTitle('');
  }

  async function exportTripToGoogleCalendar(trip: Trip) {
    const start = trip.startDate.replace(/-/g, '');
    const endDate = new Date(`${trip.endDate}T00:00:00.000Z`);
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    const end = endDate.toISOString().slice(0, 10).replace(/-/g, '');
    const details = `${trip.notes || 'TerraQuest trip'}\nCountries: ${trip.countryCodes.join(', ')}`;
    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(trip.name)}&dates=${start}/${end}&details=${encodeURIComponent(details)}`;
    await Linking.openURL(url);
  }

  async function exportTripFile(trip: Trip) {
    const start = trip.startDate.replace(/-/g, '');
    const endDate = new Date(`${trip.endDate}T00:00:00.000Z`);
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    const end = endDate.toISOString().slice(0, 10).replace(/-/g, '');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TerraQuest//Travel Trip//EN',
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${trip.name.replace(/\\/g, '\\\\').replace(/[\n,;]/g, ' ')}`,
      `DESCRIPTION:${(trip.notes || 'TerraQuest trip').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    await Share.share({ title: `${trip.name}.ics`, message: ics });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Intelligent trip planner" title="Your expeditions" description="Create offline trips and keep a clear day-by-day plan." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>{editingTripId ? 'Edit trip' : 'Create trip'}</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Trip name" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={countryCode} onChangeText={setCountryCode} placeholder="Country codes, comma separated (for example JPN, KOR)" placeholderTextColor={colors.secondary} autoCapitalize="characters" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={startDate} onChangeText={setStartDate} placeholder="Start YYYY-MM-DD" placeholderTextColor={colors.secondary} style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
          <TextInput value={endDate} onChangeText={setEndDate} placeholder="End YYYY-MM-DD" placeholderTextColor={colors.secondary} style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        </View>
        <TextInput value={budget} onChangeText={setBudget} placeholder="Travel budget (USD)" placeholderTextColor={colors.secondary} keyboardType="decimal-pad" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={travellers} onChangeText={setTravellers} placeholder="Travellers" placeholderTextColor={colors.secondary} keyboardType="number-pad" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
          <TextInput value={currency} onChangeText={value => setCurrency(value.toUpperCase())} placeholder="Currency" placeholderTextColor={colors.secondary} autoCapitalize="characters" maxLength={3} style={{ width: 96, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        </View>
        <TextInput value={accommodation} onChangeText={setAccommodation} placeholder="Accommodation details" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={transport} onChangeText={setTransport} placeholder="Transport details" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={notes} onChangeText={setNotes} placeholder="Travel notes" placeholderTextColor={colors.secondary} multiline style={{ minHeight: 90, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14, paddingTop: 12 }} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void createTrip()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>{editingTripId ? 'Save changes offline' : 'Save trip offline'}</Text>
        </Pressable>
        {editingTripId ? (
          <Pressable accessibilityRole="button" onPress={cancelEditing} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.secondary }}>Cancel edit</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: spacing[12] }}>
        {trips.map(trip => (
          <View key={trip.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{trip.name}</Text>
            <Text style={{ color: colors.secondary }}>{trip.startDate} → {trip.endDate}</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>{trip.countryCodes.join(' · ') || 'No country selected'} · {trip.budget} {trip.currency}</Text>
            {trip.notes ? <Text style={{ color: colors.secondary }}>{trip.notes}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TextInput value={activityDay} onChangeText={setActivityDay} keyboardType="number-pad" placeholder="Day" placeholderTextColor={colors.secondary} style={{ width: 70, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, textAlign: 'center' }} />
              <TextInput value={activityTitle} onChangeText={setActivityTitle} placeholder="Activity" placeholderTextColor={colors.secondary} style={{ flex: 1, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
              <Pressable accessibilityRole="button" onPress={() => void addActivity(trip.id)} style={{ minWidth: 44, minHeight: 44, borderRadius: radii[12], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.onAccent, fontWeight: '800' }}>+</Text>
              </Pressable>
            </View>
            {trip.activities.map((activity, index) => (
              <View key={activity.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: activity.completed }} onPress={() => void updateActivities(trip.id, current => ({ ...current, activities: current.activities.map(item => item.id === activity.id ? { ...item, completed: !item.completed } : item) }))} style={{ width: 36, height: 36, borderRadius: radii.pill, borderWidth: 1, borderColor: activity.completed ? colors.accent : colors.border, backgroundColor: activity.completed ? colors.accent : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: activity.completed ? colors.onAccent : colors.secondary }}>{activity.completed ? '✓' : ''}</Text>
                </Pressable>
                <Text style={{ flex: 1, color: colors.text }}>Day {activity.day}: {activity.title}</Text>
                <Pressable accessibilityRole="button" disabled={index === 0} onPress={() => void updateActivities(trip.id, current => {
                  const activities = [...current.activities];
                  const previous = activities[index - 1];
                  const currentActivity = activities[index];
                  if (!previous || !currentActivity) return current;
                  activities[index - 1] = currentActivity;
                  activities[index] = previous;
                  return { ...current, activities };
                })}><Text style={{ color: index === 0 ? colors.muted : colors.accent }}>↑</Text></Pressable>
                <Pressable accessibilityRole="button" disabled={index === trip.activities.length - 1} onPress={() => void updateActivities(trip.id, current => {
                  const activities = [...current.activities];
                  const next = activities[index + 1];
                  const currentActivity = activities[index];
                  if (!next || !currentActivity) return current;
                  activities[index] = next;
                  activities[index + 1] = currentActivity;
                  return { ...current, activities };
                })}><Text style={{ color: index === trip.activities.length - 1 ? colors.muted : colors.accent }}>↓</Text></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${activity.title}`} onPress={() => void updateActivities(trip.id, current => ({
                  ...current,
                  activities: current.activities.filter(item => item.id !== activity.id),
                }))}><Text style={{ color: colors.error }}>×</Text></Pressable>
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
              <Pressable accessibilityRole="button" onPress={() => void exportTripToGoogleCalendar(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Google Calendar</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void exportTripFile(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Export .ics</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`https://www.google.com/travel/flights?q=${encodeURIComponent(trip.countryCodes.join(' '))}`)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Search flights</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`https://www.google.com/travel/search?q=${encodeURIComponent(`hotels ${trip.countryCodes.join(' ')}`)}`)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Search hotels</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => startEditing(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Edit trip</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void removeTrip(trip.id)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.error }}>Delete trip</Text>
              </Pressable>
            </View>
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
  const cancelled = useRef(false);
  const [packs, setPacks] = useState<DestinationPack[]>([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [progress, setProgress] = useState<string | null>(null);
  const [storageLimitMb, setStorageLimitMb] = useState('50');
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    void listDestinationPacks(ownerId).then(setPacks);
    void AsyncStorage.getItem(`terraquest.destination-pack-limit.v1.${ownerId}`).then(value => {
      if (value) setStorageLimitMb(value);
    });
  }, [ownerId]);

  const storageBytes = packs.reduce((total, pack) => total + JSON.stringify(pack).length * 2, 0);

  async function downloadPack() {
    const country = countries.find(item => item.cca3 === selectedCode);
    if (!country) return;
    const limitMb = Number(storageLimitMb);
    if (!Number.isInteger(limitMb) || limitMb < 1 || limitMb > 512) {
      setStorageError('Storage limit must be a whole number between 1 and 512 MB.');
      return;
    }
    setStorageError(null);
    cancelled.current = false;
    setProgress(`Collecting saved travel data for ${country.name.common}…`);
    try {
      const now = new Date();
      const trips = await listTrips(ownerId);
      const savedPlaces = await listSavedPlaces(ownerId);
      const emergencyContacts: EmergencyContactRecord[] = await listEmergencyContacts(ownerId);
      const countryTrips = trips.filter(trip => trip.countryCodes.includes(country.cca3));
      let cachedRates: ExchangeRateSnapshot | null = null;
      let rateCacheWarning: string | null = null;
      if (countryTrips[0]) {
        try {
          cachedRates = await getExchangeRateSnapshot(ownerId, countryTrips[0].currency);
        } catch (cause) {
          rateCacheWarning = cause instanceof Error
            ? `Cached currency rates could not be read; the pack will omit them (${cause.message}).`
            : 'Cached currency rates could not be read; the pack will omit them.';
        }
      }
      if (cancelled.current) {
        setProgress(null);
        return;
      }
      const pack: DestinationPack = {
        countryCode: country.cca3,
        countrySnapshot: country,
        savedPlaces: savedPlaces.filter(place =>
          place.provider !== 'google' &&
          place.address?.toLowerCase().includes(country.name.common.toLowerCase()),
        ),
        savedGooglePlaceIds: savedPlaces.flatMap(place =>
          place.provider === 'google' &&
          place.placeId &&
          place.countryCode === country.cca3
            ? [place.placeId]
            : [],
        ),
        itinerary: countryTrips,
        exchangeRates: cachedRates?.rates ?? {},
        ...(cachedRates ? {
          exchangeRatesBase: cachedRates.base,
          exchangeRatesUpdatedAt: cachedRates.date,
        } : {}),
        phrases: offlineTravelPhrases.map(phrase => ({ ...phrase })),
        emergencyContacts: emergencyContacts.map(({ label, phone }) => ({ label, number: phone })),
        culturalNotes: [],
        downloadedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      };
      const previousPack = packs.find(item => item.countryCode === pack.countryCode);
      const estimatedBytes = Math.max(0, storageBytes - (previousPack ? JSON.stringify(previousPack).length * 2 : 0)) +
        JSON.stringify(pack).length * 2;
      if (estimatedBytes > limitMb * 1024 * 1024) {
        setStorageError(`This pack would exceed your ${limitMb} MB local storage limit.`);
        setProgress(null);
        return;
      }
      if (cancelled.current) {
        setProgress(null);
        return;
      }
      setProgress('Saving destination pack offline…');
      setPacks(await saveDestinationPack(ownerId, pack));
      setProgress(null);
      setStorageError(rateCacheWarning);
      await AsyncStorage.setItem(`terraquest.destination-pack-limit.v1.${ownerId}`, String(limitMb));
    } catch (cause) {
      setStorageError(cause instanceof Error ? `Destination pack could not be saved: ${cause.message}` : 'Destination pack could not be saved.');
      setProgress(null);
    }
  }

  async function removePack(code: string) {
    try {
      setPacks(await deleteDestinationPack(ownerId, code));
      setStorageError(null);
    } catch (cause) {
      setStorageError(cause instanceof Error ? `Destination pack could not be deleted: ${cause.message}` : 'Destination pack could not be deleted.');
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Offline expedition mode" title="Destination packs" description="Bundle verified country data, trips, places and saved travel notes." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Download a country pack</Text>
        <Text style={{ color: colors.secondary, fontSize: 12 }}>
          Estimated pack content: {(storageBytes / (1024 * 1024)).toFixed(2)} MB · configured pack limit {storageLimitMb} MB. This JSON-size estimate excludes database overhead. No verified cultural data, weather forecast or map tiles are bundled; English source phrases and cached reference rates are included when available.
        </Text>
        <TextInput value={storageLimitMb} onChangeText={setStorageLimitMb} onEndEditing={() => {
          const value = Number(storageLimitMb);
          if (Number.isInteger(value) && value >= 1 && value <= 512) {
            void AsyncStorage.setItem(`terraquest.destination-pack-limit.v1.${ownerId}`, String(value));
            setStorageError(null);
          } else {
            setStorageError('Storage limit must be a whole number between 1 and 512 MB.');
          }
        }} placeholder="Storage limit (MB)" placeholderTextColor={colors.secondary} keyboardType="number-pad" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {countries.map(country => (
            <Pressable key={country.cca3} accessibilityRole="button" accessibilityState={{ selected: selectedCode === country.cca3 }} onPress={() => setSelectedCode(country.cca3)} style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: selectedCode === country.cca3 ? colors.accent : colors.border, backgroundColor: selectedCode === country.cca3 ? colors.accent : colors.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
              <Text style={{ color: selectedCode === country.cca3 ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>{country.name.common}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {progress ? <Text style={{ color: colors.accent }}>{progress}</Text> : null}
        {storageError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{storageError}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!selectedCode || !!progress} onPress={() => void downloadPack()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, opacity: selectedCode && !progress ? 1 : 0.5, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Download pack</Text>
        </Pressable>
        {progress ? (
          <Pressable accessibilityRole="button" onPress={() => { cancelled.current = true; setProgress('Cancellation requested…'); }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.error, fontWeight: '700' }}>Cancel download</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: spacing[12] }}>
        {packs.map(pack => (
          <View key={pack.countryCode} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{pack.countryCode} destination pack</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>Downloaded {new Date(pack.downloadedAt).toLocaleString()}</Text>
            {pack.savedGooglePlaceIds?.length ? (
              <Text style={{ color: colors.secondary, fontSize: 12 }}>
                {pack.savedGooglePlaceIds.length} Google Place ID reference(s); place details require an online refresh.
              </Text>
            ) : null}
            {pack.exchangeRatesBase && pack.exchangeRatesUpdatedAt ? (
              <Text style={{ color: colors.secondary, fontSize: 12 }}>
                Cached {pack.exchangeRatesBase} reference rates dated {pack.exchangeRatesUpdatedAt}; not live.
              </Text>
            ) : null}
            <Text style={{ color: new Date(pack.expiresAt) > new Date() ? colors.secondary : colors.error, fontSize: 12 }}>
              {new Date(pack.expiresAt) > new Date()
                ? `Local retention until ${new Date(pack.expiresAt).toLocaleDateString()}; source freshness is not guaranteed.`
                : 'Local pack retention expired; the saved snapshot may be stale.'}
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
