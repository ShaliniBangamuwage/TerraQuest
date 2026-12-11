import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateKey(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
    ? date
    : null;
}

function DateSelectField({
  label,
  value,
  minimumDate,
  onChange,
}: {
  label: string;
  value: string;
  minimumDate?: string;
  onChange: (date: string) => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => {
    const initial = parseDateKey(value) ?? new Date();
    return new Date(Date.UTC(initial.getUTCFullYear(), initial.getUTCMonth(), 1));
  });
  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const days: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  function openPicker() {
    const initial = parseDateKey(value) ?? new Date();
    setMonth(new Date(Date.UTC(initial.getUTCFullYear(), initial.getUTCMonth(), 1)));
    setVisible(true);
  }

  function changeMonth(delta: number) {
    setMonth(current => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1)));
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${label.toLowerCase()}`} onPress={openPicker} style={{ flex: 1, minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
        <Text style={{ color: value ? colors.text : colors.secondary, fontSize: 12 }}>{value || `Select ${label.toLowerCase()}`}</Text>
      </Pressable>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', paddingTop: Math.max(insets.top, spacing[20]), paddingRight: Math.max(insets.right, spacing[20]), paddingBottom: Math.max(insets.bottom, spacing[20]), paddingLeft: Math.max(insets.left, spacing[20]) }}>
          <View style={{ borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>{label}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => changeMonth(-1)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.accent, fontSize: 20 }}>‹</Text>
              </Pressable>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => changeMonth(1)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.accent, fontSize: 20 }}>›</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <Text key={day} style={{ width: '14.2857%', height: 32, color: colors.secondary, textAlign: 'center', fontSize: 11 }}>{day}</Text>
              ))}
              {days.map((day, index) => {
                if (day === null) return <View key={`empty-${index}`} style={{ width: '14.2857%', height: 44 }} />;
                const selectedDate = dateKey(year, monthIndex, day);
                const disabled = Boolean(minimumDate && selectedDate < minimumDate);
                const selected = value === selectedDate;
                return (
                  <Pressable key={selectedDate} accessibilityRole="button" accessibilityLabel={selectedDate} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => {
                    onChange(selectedDate);
                    setVisible(false);
                  }} style={{ width: '14.2857%', height: 44, borderRadius: radii.pill, backgroundColor: selected ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
                    <Text style={{ color: selected ? colors.onAccent : disabled ? colors.muted : colors.text, fontWeight: selected ? '800' : '500' }}>{day}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const tripCurrencyOptions = [
  'AED', 'AUD', 'BDT', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EGP', 'EUR', 'GBP',
  'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KRW', 'LKR', 'MAD', 'MXN', 'MYR',
  'NOK', 'NZD', 'PHP', 'PLN', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'USD', 'VND', 'ZAR',
];

export function TripPlannerScreen({ navigation }: TripProps) {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const countries = useAppSelector(state => state.countries.items);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [name, setName] = useState('');
  const [countryCodes, setCountryCodes] = useState<string[]>([]);
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [manualCountryCode, setManualCountryCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [customCurrency, setCustomCurrency] = useState('');
  const [customCurrencyVisible, setCustomCurrencyVisible] = useState(false);
  const [travellers, setTravellers] = useState(1);
  const [accommodation, setAccommodation] = useState('');
  const [transport, setTransport] = useState('');
  const [notes, setNotes] = useState('');
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [activityTitle, setActivityTitle] = useState('');
  const [activityDay, setActivityDay] = useState(1);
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
    const travellerCount = travellers;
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
    if (!countryCodes.length) {
      setError('Choose at least one destination country.');
      return;
    }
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
      setCountryCodes([]);
      setStartDate('');
      setEndDate('');
      setBudget('');
      setCurrency('USD');
      setTravellers(1);
      setAccommodation('');
      setTransport('');
      setNotes('');
      setEditingTripId(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The trip could not be saved.');
    }
  }

  function addManualCountryCode() {
    const code = manualCountryCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setError('Enter a valid three-letter country code.');
      return;
    }
    setCountryCodes(current => current.includes(code) ? current : [...current, code]);
    setManualCountryCode('');
    setError(null);
  }

  function applyCustomCurrency() {
    const code = customCurrency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setError('Use a three-letter currency code.');
      return;
    }
    setCurrency(code);
    setCustomCurrency('');
    setCustomCurrencyVisible(false);
    setError(null);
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
    setCountryCodes(trip.countryCodes);
    setStartDate(trip.startDate);
    setEndDate(trip.endDate);
    setBudget(String(trip.budget));
    setCurrency(trip.currency);
    setTravellers(trip.travellers);
    setAccommodation(trip.accommodation);
    setTransport(trip.transport);
    setNotes(trip.notes);
  }

  function cancelEditing() {
    setEditingTripId(null);
    setName('');
    setCountryCodes([]);
    setStartDate('');
    setEndDate('');
    setBudget('');
    setCurrency('USD');
    setTravellers(1);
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
    const day = Math.max(1, activityDay);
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

  async function exportTripToCalendar(trip: Trip) {
    await exportTripFile(trip);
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
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${trip.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'terraquest-trip'}.ics`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({ title: `${trip.name}.ics`, message: ics });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Intelligent trip planner" title="Your expeditions" description="Create offline trips and keep a clear day-by-day plan." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>{editingTripId ? 'Edit trip' : 'Create trip'}</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Trip name" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Choose trip destination countries" onPress={() => setCountryPickerVisible(true)} style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
          <Text style={{ color: countryCodes.length ? colors.text : colors.secondary }}>
            {countryCodes.length
              ? countryCodes.map(code => countries.find(country => country.cca3 === code)?.name.common ?? code).join(' · ')
              : 'Choose one or more destination countries'}
          </Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <DateSelectField label="Start date" value={startDate} onChange={setStartDate} />
          <DateSelectField label="End date" value={endDate} {...(startDate ? { minimumDate: startDate } : {})} onChange={setEndDate} />
        </View>
        <TextInput value={budget} onChangeText={setBudget} placeholder={`Travel budget (${currency})`} placeholderTextColor={colors.secondary} keyboardType="decimal-pad" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <Text style={{ color: colors.secondary, fontSize: 11 }}>Budget currency</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {Array.from(new Set([...tripCurrencyOptions, currency])).map(code => (
            <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected: currency === code }} onPress={() => {
              setCurrency(code);
              setCustomCurrencyVisible(false);
            }} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: currency === code ? colors.accent : colors.border, backgroundColor: currency === code ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: currency === code ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>{code}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setCustomCurrencyVisible(value => !value)} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, justifyContent: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 12 }}>Other…</Text>
          </Pressable>
        </ScrollView>
        {customCurrencyVisible ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={customCurrency} onChangeText={value => setCustomCurrency(value.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase())} placeholder="Other 3-letter code" placeholderTextColor={colors.secondary} accessibilityLabel="Custom trip currency code" autoCapitalize="characters" maxLength={3} style={{ flex: 1, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
            <Pressable accessibilityRole="button" onPress={applyCustomCurrency} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radii[12], backgroundColor: colors.accent, justifyContent: 'center' }}>
              <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Use</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 }}>
          <Text style={{ color: colors.secondary }}>Travellers</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove one traveller" disabled={travellers <= 1} onPress={() => setTravellers(value => Math.max(1, value - 1))} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: travellers <= 1 ? colors.muted : colors.accent, fontSize: 20 }}>−</Text>
            </Pressable>
            <Text accessibilityLabel={`${travellers} travellers`} style={{ color: colors.text, fontWeight: '700' }}>{travellers}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Add one traveller" disabled={travellers >= 100} onPress={() => setTravellers(value => Math.min(100, value + 1))} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: travellers >= 100 ? colors.muted : colors.accent, fontSize: 20 }}>+</Text>
            </Pressable>
          </View>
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous itinerary day" disabled={activityDay <= 1} onPress={() => setActivityDay(day => Math.max(1, day - 1))} style={{ width: 40, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: activityDay <= 1 ? colors.muted : colors.accent }}>−</Text>
              </Pressable>
              <Text accessibilityLabel={`Itinerary day ${activityDay}`} style={{ color: colors.text }}>Day {activityDay}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Next itinerary day" onPress={() => setActivityDay(day => day + 1)} style={{ width: 40, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>+</Text>
              </Pressable>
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
              <Pressable accessibilityRole="button" onPress={() => void exportTripToCalendar(trip)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Add to calendar</Text>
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
      <Modal visible={countryPickerVisible} transparent animationType="fade" onRequestClose={() => setCountryPickerVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', paddingTop: Math.max(insets.top, spacing[20]), paddingRight: Math.max(insets.right, spacing[20]), paddingBottom: Math.max(insets.bottom, spacing[20]), paddingLeft: Math.max(insets.left, spacing[20]) }}>
          <View style={{ maxHeight: '85%', borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>Choose destination countries</Text>
            <TextInput value={countrySearch} onChangeText={setCountrySearch} placeholder="Search countries" placeholderTextColor={colors.secondary} accessibilityLabel="Search destination countries" style={{ height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={manualCountryCode} onChangeText={value => setManualCountryCode(value.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase())} placeholder="Other 3-letter code" placeholderTextColor={colors.secondary} accessibilityLabel="Custom country code" autoCapitalize="characters" maxLength={3} style={{ flex: 1, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12 }} />
              <Pressable accessibilityRole="button" onPress={addManualCountryCode} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radii[12], backgroundColor: colors.accent, justifyContent: 'center' }}>
                <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Add code</Text>
              </Pressable>
            </View>
            <ScrollView>
              {countries
                .filter(country => country.name.common.toLowerCase().includes(countrySearch.trim().toLowerCase()))
                .map(country => {
                  const selected = countryCodes.includes(country.cca3);
                  return (
                    <Pressable key={country.cca3} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setCountryCodes(current => selected
                      ? current.filter(code => code !== country.cca3)
                      : [...current, country.cca3])} style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <Text style={{ color: selected ? colors.accent : colors.text, fontWeight: selected ? '700' : '500' }}>{country.name.common}</Text>
                      <Text style={{ color: colors.accent }}>{selected ? 'Selected' : 'Select'}</Text>
                    </Pressable>
                  );
                })}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => {
              setCountryPickerVisible(false);
              setCountrySearch('');
            }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Done ({countryCodes.length})</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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

  async function chooseStorageLimit(limitMb: number) {
    setStorageLimitMb(String(limitMb));
    try {
      await AsyncStorage.setItem(`terraquest.destination-pack-limit.v1.${ownerId}`, String(limitMb));
      setStorageError(null);
    } catch (cause) {
      setStorageError(cause instanceof Error
        ? `Storage limit could not be saved: ${cause.message}`
        : 'Storage limit could not be saved.');
    }
  }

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
          place.provider !== 'osm' &&
          place.address?.toLowerCase().includes(country.name.common.toLowerCase()),
        ),
        savedOsmPlaceIds: savedPlaces.flatMap(place =>
          place.provider === 'osm' &&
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
        <Text style={{ color: colors.secondary, fontSize: 11 }}>Quick storage limits (MB)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {[25, 50, 100, 250, 512].map(limit => (
            <Pressable key={limit} accessibilityRole="button" accessibilityState={{ selected: storageLimitMb === String(limit) }} onPress={() => void chooseStorageLimit(limit)} style={{ minHeight: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: storageLimitMb === String(limit) ? colors.accent : colors.border, backgroundColor: storageLimitMb === String(limit) ? colors.accent : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: storageLimitMb === String(limit) ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>{limit} MB</Text>
            </Pressable>
          ))}
        </ScrollView>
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
            {pack.savedOsmPlaceIds?.length ? (
              <Text style={{ color: colors.secondary, fontSize: 12 }}>
                {pack.savedOsmPlaceIds.length} OpenStreetMap place reference(s); place details require an online refresh.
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
