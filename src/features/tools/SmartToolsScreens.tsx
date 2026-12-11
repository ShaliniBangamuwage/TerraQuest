import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as Speech from 'expo-speech';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from '../../services/api/backendApi';
import { listTrips, type Trip } from '../../services/travelStorage';

type ToolProps<T extends 'Translator' | 'TravelGuardian' | 'DigitalPassport'> =
  NativeStackScreenProps<RootStackParamList, T>;

const essentialPhrases = [
  ['Emergency', 'Please help me.', ''],
  ['Emergency', 'I need a doctor.', ''],
  ['Transport', 'Where is the nearest station?', ''],
  ['Transport', 'Please take me to this address.', ''],
  ['Food', 'Does this contain allergens?', ''],
  ['Accommodation', 'I have a reservation.', ''],
] as const;

export function TranslatorScreen({ navigation }: ToolProps<'Translator'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const [source, setSource] = useState('en');
  const [target, setTarget] = useState('es');
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ text: string; result: string }[]>([]);

  useEffect(() => {
    void AsyncStorage.getItem('terraquest.translation-history.v1').then(value => {
      if (!value) return;
      try {
        setHistory(JSON.parse(value) as { text: string; result: string }[]);
      } catch {
        setHistory([]);
      }
    });
  }, []);

  async function translate() {
    setError(null);
    setResult(null);
    if (!text.trim()) {
      setError('Enter text to translate.');
      return;
    }
    try {
      const response = await authenticatedJson<{ translatedText: string }>('/google/translate', {
        method: 'POST',
        body: JSON.stringify({ text: text.trim(), source, target }),
      });
      setResult(response.translatedText);
      const updated = [{ text: text.trim(), result: response.translatedText }, ...history].slice(0, 30);
      setHistory(updated);
      await AsyncStorage.setItem('terraquest.translation-history.v1', JSON.stringify(updated));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Translation is unavailable offline.');
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Travel language assistant" title="Translate clearly" description="Use Google Cloud Translation when configured, plus offline essential phrases." />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={source} onChangeText={value => setSource(value.toLowerCase())} placeholder="Source (en)" placeholderTextColor={colors.secondary} autoCapitalize="none" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
        <TextInput value={target} onChangeText={value => setTarget(value.toLowerCase())} placeholder="Target (es)" placeholderTextColor={colors.secondary} autoCapitalize="none" style={{ flex: 1, height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }} />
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
      {essentialPhrases.map(([category, phrase]) => (
        <View key={phrase} style={{ borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[12], flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.accent, fontSize: 10, textTransform: 'uppercase' }}>{category}</Text>
            <Text style={{ color: colors.text }}>{phrase}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void Speech.speak(phrase, { language: 'en' })}>
            <Text style={{ color: colors.secondary }}>Speak</Text>
          </Pressable>
        </View>
      ))}
      {history.length ? <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Recent translations</Text> : null}
      {history.slice(0, 5).map(item => (
        <View key={`${item.text}-${item.result}`} style={{ borderRadius: radii[12], backgroundColor: colors.surface, padding: spacing[12] }}>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>{item.text}</Text>
          <Text style={{ color: colors.text }}>{item.result}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

type Contact = { id: string; label: string; phone: string };

export function TravelGuardianScreen({ navigation }: ToolProps<'TravelGuardian'>) {
  const { colors, spacing, radii } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const ownerId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [label, setLabel] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    void AsyncStorage.getItem(`terraquest.guardian.contacts.v1.${ownerId}`).then(value => {
      if (!value) return;
      try { setContacts(JSON.parse(value) as Contact[]); } catch { setContacts([]); }
    });
  }, [ownerId]);

  async function saveContact() {
    if (!label.trim() || !phone.trim()) return;
    const updated = [...contacts, { id: `${Date.now()}`, label: label.trim(), phone: phone.trim() }];
    setContacts(updated);
    setLabel('');
    setPhone('');
    await AsyncStorage.setItem(`terraquest.guardian.contacts.v1.${ownerId}`, JSON.stringify(updated));
  }

  async function shareLocation() {
    await Share.share({
      message: 'I am using TerraQuest Travel Guardian. This message does not automatically contact emergency services. Please follow up and check my current location.',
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
        <Pressable accessibilityRole="button" onPress={() => void saveContact()} style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Save contact</Text>
        </Pressable>
        {contacts.map(contact => (
          <View key={contact.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
            <View>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{contact.label}</Text>
              <Text style={{ color: colors.secondary }}>{contact.phone}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:${contact.phone.replace(/[^0-9+]/g, '')}`)}><Text style={{ color: colors.accent, fontWeight: '700' }}>Dial</Text></Pressable>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => void shareLocation()} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Share location message</Text>
      </Pressable>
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
  const [entries, setEntries] = useState<{ id: string; title: string; body: string; visitedAt: string }[]>([]);

  useEffect(() => {
    void listTrips(ownerId).then(setTrips);
    void AsyncStorage.getItem(`terraquest.passport.entries.v1.${ownerId}`).then(value => {
      if (!value) return;
      try { setEntries(JSON.parse(value)); } catch { setEntries([]); }
    });
  }, [ownerId]);

  const visitedCodes = Array.from(new Set(trips.flatMap(trip =>
    trip.endDate < new Date().toISOString().slice(0, 10) ? trip.countryCodes : [],
  )));

  async function saveEntry() {
    if (!title.trim() || !body.trim()) return;
    const updated = [{ id: `${Date.now()}`, title: title.trim(), body: body.trim(), visitedAt: new Date().toISOString() }, ...entries];
    setEntries(updated);
    setTitle('');
    setBody('');
    await AsyncStorage.setItem(`terraquest.passport.entries.v1.${ownerId}`, JSON.stringify(updated));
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
        </View>
      ))}
    </ScrollView>
  );
}
