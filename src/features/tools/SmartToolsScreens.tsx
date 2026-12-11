import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as Speech from 'expo-speech';
import * as Location from 'expo-location';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { offlineTravelPhrases } from '../../services/offlinePhrases';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from '../../services/api/backendApi';
import {
  deleteEmergencyContact,
  deleteJournalEntry,
  getLastKnownLocation,
  listEmergencyContacts,
  listJournalEntries,
  listTrips,
  saveEmergencyContact,
  saveJournalEntry,
  saveLastKnownLocation,
  type EmergencyContactRecord,
  type Trip,
  type TravelJournalEntry,
} from '../../services/travelStorage';

type ToolProps<T extends 'Translator' | 'TravelGuardian' | 'DigitalPassport'> =
  NativeStackScreenProps<RootStackParamList, T>;

const translationLanguages = [
  { code: 'ar', name: 'Arabic' },
  { code: 'bn', name: 'Bengali' },
  { code: 'zh-CN', name: 'Chinese (Simplified)' },
  { code: 'zh-TW', name: 'Chinese (Traditional)' },
  { code: 'nl', name: 'Dutch' },
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'el', name: 'Greek' },
  { code: 'hi', name: 'Hindi' },
  { code: 'id', name: 'Indonesian' },
  { code: 'it', name: 'Italian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'fa', name: 'Persian' },
  { code: 'pl', name: 'Polish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ru', name: 'Russian' },
  { code: 'es', name: 'Spanish' },
  { code: 'sw', name: 'Swahili' },
  { code: 'th', name: 'Thai' },
  { code: 'tr', name: 'Turkish' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'vi', name: 'Vietnamese' },
] as const;

export function TranslatorScreen({ navigation }: ToolProps<'Translator'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const translationHistoryKey = `terraquest.translation-history.v1.${ownerId}`;
  const [source, setSource] = useState('en');
  const [target, setTarget] = useState('es');
  const [languagePicker, setLanguagePicker] = useState<'source' | 'target' | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ text: string; result: string; favourite?: boolean }[]>([]);

  useEffect(() => {
    void AsyncStorage.getItem(translationHistoryKey).then(value => {
      if (!value) return;
      try {
        setHistory(JSON.parse(value) as { text: string; result: string }[]);
      } catch {
        setHistory([]);
      }
    });
  }, [translationHistoryKey]);

  async function translate() {
    setError(null);
    setResult(null);
    if (!text.trim()) {
      setError('Enter text to translate.');
      return;
    }
    if (
      !translationLanguages.some(language => language.code === target) ||
      (source !== 'auto' && !translationLanguages.some(language => language.code === source))
    ) {
      setError('Choose a supported source and target language.');
      return;
    }
    try {
      const response = await authenticatedJson<{ translatedText: string }>('/providers/translate', {
        method: 'POST',
        body: JSON.stringify({ text: text.trim(), ...(source === 'auto' ? {} : { source }), target }),
      });
      setResult(response.translatedText);
      const updated = [{ text: text.trim(), result: response.translatedText, favourite: false }, ...history].slice(0, 30);
      setHistory(updated);
      await AsyncStorage.setItem(translationHistoryKey, JSON.stringify(updated));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Translation is unavailable offline.');
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Travel language assistant" title="Translate clearly" description="Use free online translation when available, plus offline essential phrases." />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose source language" onPress={() => setLanguagePicker('source')} style={{ flex: 1, minHeight: 52, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
          <Text style={{ color: colors.secondary, fontSize: 10 }}>FROM</Text>
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {source === 'auto' ? 'Detect automatically' : translationLanguages.find(language => language.code === source)?.name ?? 'Choose language'}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose target language" onPress={() => setLanguagePicker('target')} style={{ flex: 1, minHeight: 52, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
          <Text style={{ color: colors.secondary, fontSize: 10 }}>TO</Text>
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {translationLanguages.find(language => language.code === target)?.name ?? 'Choose language'}
          </Text>
        </Pressable>
      </View>
      <TextInput value={text} onChangeText={setText} placeholder="Type travel text" placeholderTextColor={colors.secondary} multiline style={{ minHeight: 110, borderRadius: radii[16], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, padding: 14 }} />
      {error ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{error}</Text> : null}
      {result ? (
        <View style={{ borderRadius: radii[16], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 16 }}>{result}</Text>
          <Pressable accessibilityRole="button" onPress={() => void Speech.speak(result, { language: target })} style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Speak translation</Text>
          </Pressable>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => void translate()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Translate</Text>
      </Pressable>
      <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Offline essential phrases</Text>
      {offlineTravelPhrases.map(({ category, source }) => (
        <View key={source} style={{ borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[12], flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.accent, fontSize: 10, textTransform: 'uppercase' }}>{category}</Text>
            <Text style={{ color: colors.text }}>{source}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void Speech.speak(source, { language: 'en' })}>
            <Text style={{ color: colors.secondary }}>Speak</Text>
          </Pressable>
        </View>
      ))}
      {history.length ? <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Recent translations</Text> : null}
      {history.slice(0, 5).map(item => (
        <View key={`${item.text}-${item.result}`} style={{ borderRadius: radii[12], backgroundColor: colors.surface, padding: spacing[12] }}>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>{item.text}</Text>
          <Text style={{ color: colors.text }}>{item.result}</Text>
          <Pressable accessibilityRole="button" onPress={() => {
            const updated = history.map(entry => entry.text === item.text && entry.result === item.result
              ? { ...entry, favourite: !entry.favourite }
              : entry);
            setHistory(updated);
            void AsyncStorage.setItem(translationHistoryKey, JSON.stringify(updated));
          }} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' }}>
            <Text style={{ color: item.favourite ? colors.accent : colors.secondary, fontWeight: '700' }}>
              {item.favourite ? 'Saved phrase' : 'Save phrase'}
            </Text>
          </Pressable>
        </View>
      ))}
      <Modal
        visible={languagePicker !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLanguagePicker(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', paddingTop: Math.max(insets.top, spacing[20]), paddingRight: Math.max(insets.right, spacing[20]), paddingBottom: Math.max(insets.bottom, spacing[20]), paddingLeft: Math.max(insets.left, spacing[20]) }}>
          <View style={{ maxHeight: '80%', borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>
              Choose {languagePicker === 'source' ? 'source' : 'target'} language
            </Text>
            <ScrollView>
              {languagePicker === 'source' ? (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: source === 'auto' }} onPress={() => {
                  setSource('auto');
                  setLanguagePicker(null);
                }} style={{ minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>Detect automatically</Text>
                </Pressable>
              ) : null}
              {translationLanguages.map(language => (
                <Pressable key={language.code} accessibilityRole="button" accessibilityState={{ selected: languagePicker === 'source' ? source === language.code : target === language.code }} onPress={() => {
                  if (languagePicker === 'source') setSource(language.code);
                  else setTarget(language.code);
                  setLanguagePicker(null);
                }} style={{ minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{language.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setLanguagePicker(null)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

export function TravelGuardianScreen({ navigation }: ToolProps<'TravelGuardian'>) {
  const { colors, spacing, radii } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const [contacts, setContacts] = useState<EmergencyContactRecord[]>([]);
  const [label, setLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    void listEmergencyContacts(ownerId).then(setContacts);
  }, [ownerId]);

  async function saveContact() {
    if (!label.trim() || !/^[0-9+().\-\s]{5,32}$/.test(phone.trim())) {
      setContactError('Enter a contact label and a valid phone number.');
      return;
    }
    const updated = await saveEmergencyContact(ownerId, {
      id: `${Date.now()}`,
      label: label.trim(),
      phone: phone.trim(),
    });
    setContacts(updated);
    setLabel('');
    setPhone('');
    setContactError(null);
  }

  async function removeContact(contactId: string) {
    setContacts(await deleteEmergencyContact(ownerId, contactId));
  }

  async function shareLocation() {
    setShareError(null);
    let location = await getLastKnownLocation(ownerId);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status === 'granted') {
        const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        location = {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
          accuracy: current.coords.accuracy,
          timestamp: current.timestamp,
        };
        await saveLastKnownLocation(ownerId, location);
      }
    } catch {
      // The user explicitly requested sharing, so a saved last-known position remains an option.
    }
    if (!location) {
      setShareError('No current or previously saved location is available to share.');
      return;
    }
    const coordinates = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
    const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinates)}`;
    await Share.share({
      message: `Location recorded ${new Date(location.timestamp).toLocaleString()}: ${coordinates}\n${mapLink}\n\nThis message does not contact emergency services.`,
    });
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Travel guardian" title="Safety information" description="Store trusted contacts and use official advisory sources. TerraQuest never auto-dials emergency services." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 12 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Emergency contacts</Text>
        <TextInput value={label} onChangeText={setLabel} placeholder="Contact label" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={phone} onChangeText={setPhone} placeholder="Phone number" placeholderTextColor={colors.secondary} keyboardType="phone-pad" style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        {contactError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{contactError}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void saveContact()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Save contact</Text>
        </Pressable>
        {contacts.map(contact => (
          <View key={contact.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
            <View>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{contact.label}</Text>
              <Text style={{ color: colors.secondary }}>{contact.phone}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:${contact.phone.replace(/[^0-9+]/g, '')}`)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.accent, fontWeight: '700' }}>Dial</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => void removeContact(contact.id)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.error, fontWeight: '700' }}>Delete</Text></Pressable>
            </View>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => void shareLocation()} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Share current or last known location</Text>
      </Pressable>
      {shareError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{shareError}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => void Linking.openURL('https://travel.state.gov/content/travel/en/international-travel.html')} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>Open official US travel advisories</Text>
      </Pressable>
    </ScrollView>
  );
}

export function DigitalPassportScreen({ navigation }: ToolProps<'DigitalPassport'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const favourites = useAppSelector(state => state.favourites.items);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [entries, setEntries] = useState<TravelJournalEntry[]>([]);

  useEffect(() => {
    void listTrips(ownerId).then(setTrips);
    void listJournalEntries(ownerId).then(setEntries);
  }, [ownerId]);

  const visitedCodes = Array.from(new Set(trips.flatMap(trip =>
    trip.endDate < new Date().toISOString().slice(0, 10) ? trip.countryCodes : [],
  )));

  async function saveEntry() {
    if (!title.trim() || !body.trim()) return;
    setEntries(await saveJournalEntry(ownerId, {
      id: `${Date.now()}`,
      title: title.trim(),
      body: body.trim(),
      visitedAt: new Date().toISOString(),
    }));
    setTitle('');
    setBody('');
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Digital travel passport" title="Your journey record" description="Statistics and diary entries based on your actual saved trips and favourites." />
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        {[
          ['Visited countries', visitedCodes.length],
          ['Wishlist countries', favourites.length],
          ['Completed trips', trips.filter(trip => trip.endDate < new Date().toISOString().slice(0, 10)).length],
          ['Diary entries', entries.length],
        ].map(([label, value]) => (
          <View key={String(label)} style={{ flexBasis: layout.isDesktop ? '23%' : '47%', flexGrow: 1, minHeight: 100, borderRadius: radii[16], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], justifyContent: 'center' }}>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>{label}</Text>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 26, fontWeight: '800' }}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 12 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Add travel diary entry</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="Memory title" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={body} onChangeText={setBody} placeholder="What happened?" placeholderTextColor={colors.secondary} multiline style={{ minHeight: 100, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, padding: 14 }} />
        <Pressable accessibilityRole="button" onPress={() => void saveEntry()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Save diary entry</Text>
        </Pressable>
      </View>
      {entries.map(entry => (
        <View key={entry.id} style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>{entry.title}</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>{new Date(entry.visitedAt).toLocaleDateString()}</Text>
          <Text style={{ color: colors.text }}>{entry.body}</Text>
          <Pressable accessibilityRole="button" onPress={async () => setEntries(await deleteJournalEntry(ownerId, entry.id))} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
            <Text style={{ color: colors.error, fontWeight: '700' }}>Delete entry</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}
