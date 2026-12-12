import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { NavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { authenticatedJson } from '../../services/api/backendApi';
import { authProviderMode } from '../../services/api/authProviderMode';
import { AppButton } from '../../shared/components/AppButton';
import { BrandHeader, PixabayPhotoImage } from '../../shared/components/ExpeditionUI';
import { useTheme } from '../../theme/ThemeProvider';
import { createOfflineAnswer } from './offlineAssistant';
import { getLayout } from '../../theme/tokens';
import {
  getLastKnownLocation,
  listDestinationPacks,
  listEmergencyContacts,
  listExpenses,
  listSavedPlaces,
  listTrips,
} from '../../services/travelStorage';

type Props = {
  navigation: NavigationContainerRef<RootStackParamList>;
  floating?: boolean;
  currentContext?: string;
  registerNewConversation?: (action: () => void) => void;
};
type Recommendation = { code: string; name: string; region?: string | null; flag?: string | null };
type Itinerary = { country?: Recommendation; days?: { day: number; focus: string; verifiedPlanningNote: string }[] };
type Message = {
  role: 'assistant' | 'user';
  text: string;
  mode?: 'online' | 'offline';
  recommendations?: Recommendation[];
  itinerary?: Itinerary | null;
};
type Conversation = { id: string; title: string; updatedAt?: string };
type RemoteConversation = {
  id: string;
  messages: { role: string; content: string }[];
};
type ChatResponse = {
  conversationId: string;
  reply: string;
  mode: 'online';
  recommendations?: Recommendation[];
  itinerary?: Itinerary | null;
};

function isMessageList(value: unknown): value is Message[] {
  return Array.isArray(value) && value.every(item =>
    typeof item === 'object' && item !== null &&
    'role' in item && (item.role === 'assistant' || item.role === 'user') &&
    'text' in item && typeof item.text === 'string',
  );
}

export function TerraMindScreen({
  navigation,
  floating = false,
  currentContext,
  registerNewConversation,
}: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const countries = useAppSelector(state => state.countries.items);
  const userId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const historyKey = `terraquest.terramind.history.${userId}`;
  const [loadedHistoryKey, setLoadedHistoryKey] = useState<string | null>(null);
  const historyReady = loadedHistoryKey === historyKey;
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: 'Ask about destinations, comparisons, or trip planning. Online answers use verified country tools; offline suggestions use only your cached catalogue.', mode: 'offline' },
  ]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [serviceNotice, setServiceNotice] = useState<string | null>(null);
  const [retryQuestion, setRetryQuestion] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const prompts = useMemo(() => [
    { title: 'Find a destination', icon: 'compass', prompt: 'Recommend a destination for nature and culture' },
    { title: 'Plan 3 days', icon: 'map', prompt: 'Build a three-day itinerary' },
    { title: 'Compare places', icon: 'columns', prompt: 'Compare two destinations' },
    { title: 'Travel by season', icon: 'sun', prompt: 'Recommend a destination for this season' },
  ], []);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(historyKey)
      .then(serialized => {
        if (!active) return;
        const parsed: unknown = serialized ? JSON.parse(serialized) : null;
        setMessages(isMessageList(parsed) ? parsed : [{
          role: 'assistant',
          text: 'Ask about destinations, comparisons, or trip planning. Online answers use verified country tools; offline suggestions use only your cached catalogue.',
          mode: 'offline',
        }]);
        setConversationId(null);
        setLoadedHistoryKey(historyKey);
        if (userId === 'guest') setConversations([]);
      })
      .catch(() => {
        if (active) {
          setMessages([{
            role: 'assistant',
            text: 'Ask about destinations, comparisons, or trip planning. Online answers use verified country tools; offline suggestions use only your cached catalogue.',
            mode: 'offline',
          }]);
          setConversationId(null);
          setLoadedHistoryKey(historyKey);
          setServiceNotice('Conversation history could not be restored on this device.');
        }
      })
      .finally(() => { if (active) setLoadedHistoryKey(historyKey); });

    if (userId !== 'guest' && authProviderMode === 'backend') {
      void authenticatedJson<Conversation[]>('/ai/conversations')
        .then(result => { if (active) setConversations(result); })
        .catch(() => {
          if (active) setServiceNotice('Online conversation history is unavailable; local history remains available.');
        });
    }
    return () => { active = false; };
  }, [historyKey, userId]);

  useEffect(() => {
    if (historyReady) {
      void AsyncStorage.setItem(historyKey, JSON.stringify(messages)).catch(() => {
        setServiceNotice('Conversation is available for this session but could not be saved.');
      });
    }
  }, [historyKey, historyReady, messages]);

  async function answer(prompt: string) {
    const question = prompt.trim();
    if (!question || busy) return;
    setBusy(true);
    setInput('');
    setServiceNotice(null);
    setRetryQuestion(null);
    setMessages(current => [...current, { role: 'user', text: question }]);
    if (userId !== 'guest' && authProviderMode === 'backend') {
      try {
        const result = await authenticatedJson<ChatResponse>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            message: question,
            ...(conversationId ? { conversationId } : {}),
            ...(currentContext ? { context: currentContext } : {}),
          }),
        });
        setAiStatus('online');
        setConversationId(result.conversationId);
        setMessages(current => [...current, {
          role: 'assistant',
          text: result.reply,
          mode: 'online',
          recommendations: result.recommendations ?? [],
          itinerary: result.itinerary ?? null,
        }]);
        if (!conversations.some(item => item.id === result.conversationId)) {
          setConversations(current => [{
            id: result.conversationId,
            title: question.slice(0, 120),
            updatedAt: new Date().toISOString(),
          }, ...current]);
        }
        setBusy(false);
        return;
      } catch (error) {
        setAiStatus('offline');
        setServiceNotice(`TerraMind is offline; the local guide answered instead (${error instanceof Error ? error.message : 'network error'}).`);
        setRetryQuestion(question);
      }
    } else if (userId === 'guest') {
      setServiceNotice('Sign in to use online TerraMind. This response is generated locally from cached country data.');
    } else {
      setServiceNotice('Online TerraMind requires a TerraQuest account. This response is generated locally from cached country data.');
    }
    const [tripsResult, packsResult, placesResult, expensesResult, contactsResult, locationResult] = await Promise.allSettled([
      listTrips(userId),
      listDestinationPacks(userId),
      listSavedPlaces(userId),
      listExpenses(userId),
      listEmergencyContacts(userId),
      getLastKnownLocation(userId),
    ]);
    const trips = tripsResult.status === 'fulfilled' ? tripsResult.value : [];
    const packs = packsResult.status === 'fulfilled' ? packsResult.value : [];
    const savedPlaces = placesResult.status === 'fulfilled' ? placesResult.value : [];
    const expenses = expensesResult.status === 'fulfilled' ? expensesResult.value : [];
    const contacts = contactsResult.status === 'fulfilled' ? contactsResult.value : [];
    const lastLocation = locationResult.status === 'fulfilled' ? locationResult.value : null;
    if ([tripsResult, packsResult, placesResult, expensesResult, contactsResult, locationResult]
      .some(result => result.status === 'rejected')) {
      setServiceNotice('Some local travel data could not be read; the offline guide will use only available records.');
    }
    const spendingByCurrency = Array.from(new Set(expenses.map(expense => expense.currency)))
      .map(currency => `${currency} ${expenses.filter(expense => expense.currency === currency).reduce((total, expense) => total + expense.amount, 0).toFixed(2)}`);
    const userSavedPlaces = savedPlaces.filter(place => place.provider === 'user');
    const osmPlaceReferences = savedPlaces.filter(place => place.provider === 'osm' && place.placeId).length;
    const travelContext = [
      currentContext ? currentContext : null,
      trips.length ? `Saved trips: ${trips.map(trip => `${trip.name} (${trip.countryCodes.join(', ') || 'no country'}, ${trip.startDate} to ${trip.endDate}, budget ${trip.currency} ${trip.budget.toFixed(2)}, ${trip.activities.length} activities)`).join('; ')}` : null,
      packs.length ? `Downloaded destination packs: ${packs.map(pack => `${pack.countryCode}, downloaded ${pack.downloadedAt}, expires ${pack.expiresAt}`).join('; ')}` : null,
      userSavedPlaces.length ? `Saved places: ${userSavedPlaces.slice(0, 20).map(place => `${place.name} (${place.category}${place.address ? `, ${place.address}` : ''})`).join('; ')}` : null,
      osmPlaceReferences ? `Saved OpenStreetMap place references: ${osmPlaceReferences}; provider details are not cached offline.` : null,
      spendingByCurrency.length ? `Offline spending: ${spendingByCurrency.join('; ')}. These are separate currencies; no conversion was applied.` : null,
      contacts.length ? `User emergency contacts: ${contacts.slice(0, 10).map(contact => `${contact.label}: ${contact.phone}`).join('; ')}` : null,
      packs.some(pack => pack.phrases.length)
        ? `Downloaded phrases: ${packs.flatMap(pack => pack.phrases.map(phrase =>
          `${phrase.category}: ${phrase.source}${phrase.translated ? ` → ${phrase.translated}` : ' (English source only; no verified translation saved)'}`,
        )).slice(0, 20).join('; ')}`
        : null,
      lastLocation
        ? `Last known GPS: ${lastLocation.latitude.toFixed(5)}, ${lastLocation.longitude.toFixed(5)}, recorded ${new Date(lastLocation.timestamp).toISOString()}. This is not a live location fix.`
        : null,
    ].filter((value): value is string => !!value).join('\n');
    const contextualQuestion = travelContext ? `${question}\n${travelContext}` : question;
    setMessages(current => [...current, { role: 'assistant', text: createOfflineAnswer(contextualQuestion, countries), mode: 'offline' }]);
    setBusy(false);
  }

  async function openConversation(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const remote = await authenticatedJson<RemoteConversation>(`/ai/conversations/${id}`);
      setConversationId(remote.id);
      setMessages(remote.messages.map(message => ({
        role: message.role.toLowerCase() === 'user' ? 'user' : 'assistant',
        text: message.content,
        mode: 'online',
      })));
      setServiceNotice(null);
    } catch (error) {
      setServiceNotice(error instanceof Error ? error.message : 'Unable to open this conversation.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteConversation(id: string) {
    try {
      await authenticatedJson(`/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations(current => current.filter(item => item.id !== id));
      if (conversationId === id) {
        setConversationId(null);
        setMessages([{ role: 'assistant', text: 'Start a new expedition. Online answers use verified country tools; offline suggestions use cached country data.', mode: 'offline' }]);
      }
    } catch (error) {
      setServiceNotice(error instanceof Error ? error.message : 'Unable to delete this conversation.');
    }
  }

  async function copyResponse(text: string) {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      } else {
        await Share.share({ message: text });
      }
      setServiceNotice(Platform.OS === 'web' ? 'Response copied.' : 'Response shared.');
    } catch {
      setServiceNotice('Unable to copy or share this response.');
    }
  }

  const startNewConversation = useCallback(() => {
    setConversationId(null);
    setInput('');
    setRetryQuestion(null);
    setMessages([{ role: 'assistant', text: 'Start a new expedition. Online answers use verified country tools; offline suggestions use cached country data.', mode: 'offline' }]);
    setServiceNotice(null);
  }, []);

  useEffect(() => {
    registerNewConversation?.(startNewConversation);
  }, [registerNewConversation, startNewConversation]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView contentContainerStyle={{ width: '100%', maxWidth: floating ? undefined : layout.isDesktop ? 1060 : layout.contentMaxWidth, alignSelf: 'center', padding: floating ? spacing[12] : layout.gutter, gap: spacing[16], paddingBottom: 178 }}>
        {!floating ? (
          <View style={{ height: layout.isDesktop ? 250 : 210, borderRadius: radii[28], overflow: 'hidden', backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border }}>
            <PixabayPhotoImage query="mountain expedition travel landscape" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' }} />
            <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,11,9,0.5)' }} />
            <View style={{ flex: 1, justifyContent: 'space-between', padding: spacing[16] }}>
              <BrandHeader compact />
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Feather name="zap" size={22} color={colors.accent} />
                  <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: layout.isDesktop ? 38 : 32, fontWeight: '700' }}>
                    TerraMind <Text style={{ color: colors.accent }}>AI</Text>
                  </Text>
                </View>
                <Text style={{ color: '#E4E8DE', marginTop: 4 }}>Your intelligent travel companion</Text>
                <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, backgroundColor: 'rgba(5,12,8,0.82)', borderWidth: 1, borderColor: aiStatus === 'online' ? colors.accent : colors.border }}>
                  <View style={{ width: 8, height: 8, borderRadius: radii.pill, backgroundColor: aiStatus === 'online' ? colors.accent : colors.offline }} />
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                    {aiStatus === 'online' ? 'ONLINE AI' : userId === 'guest' ? 'OFFLINE GUIDE' : aiStatus === 'offline' ? 'OFFLINE FALLBACK' : 'READY TO CONNECT'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : (
          <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: aiStatus === 'online' ? colors.accent : colors.border }}>
            <View style={{ width: 7, height: 7, borderRadius: radii.pill, backgroundColor: aiStatus === 'online' ? colors.accent : colors.offline }} />
            <Text style={{ color: colors.text, fontSize: 10, fontWeight: '700' }}>
              {aiStatus === 'online' ? 'ONLINE AI' : aiStatus === 'offline' ? 'OFFLINE FALLBACK' : 'READY TO CONNECT'}
            </Text>
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11, letterSpacing: 1 }}>✦  TRY ASKING…</Text>
          <AppButton label="New chat" tone="surface" onPress={startNewConversation} style={{ minHeight: 40, paddingHorizontal: 12 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {prompts.map((item, index) => (
            <Pressable key={item.title} accessibilityRole="button" onPress={() => void answer(item.prompt)} disabled={busy} style={{ width: layout.isDesktop ? 194 : 148, minHeight: 96, justifyContent: 'center', alignItems: 'flex-start', gap: 10, borderRadius: radii[20], borderWidth: 1, borderColor: index === 0 ? colors.accent : colors.border, backgroundColor: colors.surface, padding: 14, opacity: busy ? 0.6 : 1 }}>
              <Feather name={item.icon as React.ComponentProps<typeof Feather>['name']} size={19} color={colors.accent} />
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', textAlign: 'left' }}>{item.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {conversations.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {conversations.slice(0, 8).map(item => (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: item.id === conversationId ? colors.accent : colors.border }}>
                <Pressable accessibilityRole="button" onPress={() => void openConversation(item.id)} style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: 14 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, maxWidth: 140 }}>{item.title}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.title}`} onPress={() => void deleteConversation(item.id)} style={{ minWidth: 40, minHeight: 42, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.error }}>×</Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}
        {serviceNotice ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{serviceNotice}</Text> : null}
        {messages.map((message, index) => (
          <View key={`${message.role}-${index}`} style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '92%', gap: 8 }}>
            <View style={{
              borderRadius: radii[16],
              backgroundColor: message.role === 'user' ? colors.accent : colors.surface,
              borderWidth: 1,
              borderColor: message.role === 'user' ? colors.accent : colors.border,
              padding: spacing[16],
            }}>
              {message.mode ? (
                <Text style={{ color: message.role === 'user' ? colors.background : colors.accent, fontFamily: typography.mono, fontSize: 10, marginBottom: 6 }}>
                  {message.mode === 'online' ? 'TERRAMIND AI' : 'OFFLINE GUIDE · NOT AI-GENERATED'}
                </Text>
              ) : null}
              <Text style={{ color: message.role === 'user' ? colors.onAccent : colors.text, lineHeight: 23, fontSize: 15 }}>
                {message.text}
              </Text>
            </View>
            {message.role === 'assistant' && message.mode === 'online' ? (
              <Pressable accessibilityRole="button" onPress={() => void copyResponse(message.text)} style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingHorizontal: 8 }}>
                <Text style={{ color: colors.secondary, fontSize: 12 }}>{Platform.OS === 'web' ? 'Copy response' : 'Share response'}</Text>
              </Pressable>
            ) : null}
            {message.recommendations?.map(country => (
              <Pressable
                key={`${index}-${country.code}`}
                accessibilityRole="button"
                onPress={() => navigation.navigate('CountryDetails', { countryCode: country.code })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 10 }}
              >
                {country.flag ? <Image source={{ uri: country.flag }} style={{ width: 48, height: 34, borderRadius: 4 }} /> : null}
                <View>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{country.name}</Text>
                  <Text style={{ color: colors.secondary, fontSize: 12 }}>{country.region ?? country.code}</Text>
                </View>
              </Pressable>
            ))}
            {message.itinerary?.days?.length ? (
              <View style={{ borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[12], gap: 8 }}>
                <Text style={{ color: colors.accent, fontFamily: typography.heading, fontSize: 18 }}>
                  {message.itinerary.country?.name ?? 'Trip outline'}
                </Text>
                {message.itinerary.days.map(day => (
                  <Text key={day.day} style={{ color: colors.text, lineHeight: 20 }}>Day {day.day}: {day.focus}</Text>
                ))}
                <Text style={{ color: colors.secondary, fontSize: 11 }}>{message.itinerary.days[0]?.verifiedPlanningNote}</Text>
                {message.itinerary.country?.code ? (
                  <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CountryDetails', { countryCode: message.itinerary!.country!.code })}>
                    <Text style={{ color: colors.accent, fontWeight: '700' }}>Open country profile</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
        {busy ? <ActivityIndicator accessibilityLabel="TerraMind is thinking" color={colors.accent} /> : null}
        {retryQuestion ? <AppButton label="Retry online" tone="surface" onPress={() => void answer(retryQuestion)} disabled={busy} /> : null}
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 16, width: '100%', maxWidth: layout.isDesktop ? 1060 : layout.contentMaxWidth, alignSelf: 'center', paddingHorizontal: layout.gutter, gap: spacing[8] }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask TerraMind"
            placeholderTextColor={colors.secondary}
            onSubmitEditing={() => void answer(input)}
            editable={!busy}
            style={{ flex: 1, height: 56, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 18 }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            disabled={busy || !input.trim()}
            onPress={() => void answer(input)}
            style={{ width: 56, height: 56, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', opacity: busy || !input.trim() ? 0.6 : 1 }}
          >
            <Feather name="arrow-up-right" size={20} color={colors.onAccent} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
