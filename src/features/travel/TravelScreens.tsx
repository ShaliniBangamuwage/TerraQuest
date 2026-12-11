import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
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
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [activityTitle, setActivityTitle] = useState('');
  const [activityDay, setActivityDay] = useState('1');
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
      id: editingTripId ?? '',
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

  function startEditing(trip: Trip) {
    setEditingTripId(trip.id);
    setName(trip.name);
    setCountryCode(trip.countryCodes.join(','));
    setStartDate(trip.startDate);
    setEndDate(trip.endDate);
    setBudget(String(trip.budget));
    setNotes(trip.notes);
  }

  function cancelEditing() {
    setEditingTripId(null);
    setName('');
    setCountryCode('');
    setStartDate('');
    setEndDate('');
    setBudget('');
    setNotes('');
  }

  async function updateActivities(tripId: string, updater: (trip: Trip) => Trip) {
    const trip = trips.find(item => item.id === tripId);
    if (!trip) return;
    setTrips(await saveTrip(ownerId, updater(trip)));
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
    const end = trip.endDate.replace(/-/g, '');
    const details = `${trip.notes || 'TerraQuest trip'}\nCountries: ${trip.countryCodes.join(', ')}`;
    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(trip.name)}&dates=${start}/${end}&details=${encodeURIComponent(details)}`;
    await Linking.openURL(url);
  }

  async function exportTripFile(trip: Trip) {
    const start = trip.startDate.replace(/-/g, '');
    const end = trip.endDate.replace(/-/g, '');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TerraQuest//Travel Trip//EN',
      'BEGIN:VEVENT',
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${trip.name.replace(/[\n,]/g, ' ')}`,
      `DESCRIPTION:${(trip.notes || 'TerraQuest trip').replace(/\n/g, '\\n')}`,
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
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
              <Pressable accessibilityRole="button" onPress={() => void exportTripToGoogleCalendar(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Google Calendar</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void exportTripFile(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Export .ics</Text>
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
