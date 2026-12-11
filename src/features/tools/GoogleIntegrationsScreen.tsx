import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { authenticatedJson } from '../../services/api/backendApi';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

type Integration = 'calendar' | 'drive' | 'gmail';
type Connection = { connected: boolean; email?: string; scopes?: string[] };
type Connections = Record<Integration, Connection>;
type CalendarEvent = { id: string; summary: string; start: string; end: string; location?: string };
type GmailPreview = { id: string; subject: string; from: string; date: string; snippet: string };
type TripOption = { id: string; name: string };
type GmailBookingRecord = {
  id: string;
  tripId: string;
  gmailMessageId: string;
  subject: string;
  from: string;
  messageDate: string;
  snippet: string;
  trip?: TripOption;
};

function newIdempotencyKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 20)}`;
}

const integrationNames: Record<Integration, string> = {
  calendar: 'Google Calendar',
  drive: 'Google Drive',
  gmail: 'Gmail',
};

const emptyConnections: Connections = {
  calendar: { connected: false },
  drive: { connected: false },
  gmail: { connected: false },
};

export function GoogleIntegrationsScreen() {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const [connections, setConnections] = useState<Connections>(emptyConnections);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [messages, setMessages] = useState<GmailPreview[]>([]);
  const [trips, setTrips] = useState<TripOption[]>([]);
  const [selectedCalendarTripId, setSelectedCalendarTripId] = useState('');
  const [selectedGmailTripId, setSelectedGmailTripId] = useState('');
  const [selectedMessageId, setSelectedMessageId] = useState('');
  const [bookingRecords, setBookingRecords] = useState<GmailBookingRecord[]>([]);
  const [calendarSummary, setCalendarSummary] = useState('');
  const [calendarStartAt, setCalendarStartAt] = useState('');
  const [calendarEndAt, setCalendarEndAt] = useState('');
  const [calendarLocation, setCalendarLocation] = useState('');
  const [calendarWriteConfirm, setCalendarWriteConfirm] = useState(false);
  const [calendarIdempotencyKey, setCalendarIdempotencyKey] = useState(newIdempotencyKey);
  const [backupFileId, setBackupFileId] = useState('');
  const [restoreFileId, setRestoreFileId] = useState('');
  const [driveConfirmed, setDriveConfirmed] = useState(false);
  const [gmailConsent, setGmailConsent] = useState(false);
  const [gmailImportConfirm, setGmailImportConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function refreshConnections() {
      try {
        const status = await authenticatedJson<Connections>('/google/oauth/connections');
        const tripList = await authenticatedJson<TripOption[]>('/travel/trips');
        if (active) {
          setConnections(status);
          setTrips(tripList);
          if (status.gmail.connected) {
            const records = await authenticatedJson<GmailBookingRecord[]>('/google/oauth/integrations/gmail/booking-records');
            if (active) setBookingRecords(records);
          }
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Google connection status is unavailable.');
      }
    }
    void refreshConnections();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshConnections();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  async function run<T>(
    action: () => Promise<T>,
    onSuccess: (value: T) => void,
    successMessage: string | ((value: T) => string),
  ) {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const value = await action();
      onSuccess(value);
      setMessage(typeof successMessage === 'function' ? successMessage(value) : successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Google integration request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function connect(integration: Integration) {
    await run(async () => {
      const result = await authenticatedJson<{ authorizationUrl: string }>('/google/oauth/connect', {
        method: 'POST',
        body: JSON.stringify({ integration }),
      });
      await Linking.openURL(result.authorizationUrl);
      return result;
    }, () => undefined, `Approve ${integrationNames[integration]} access in the browser, then return here to refresh status.`);
  }

  function unlink(integration: Integration) {
    const performUnlink = () => {
      void run(
        () => authenticatedJson('/google/oauth/connect', {
          method: 'DELETE',
          body: JSON.stringify({ integration }),
        }),
        () => setConnections(current => ({ ...current, [integration]: { connected: false } })),
        `${integrationNames[integration]} was unlinked.`,
      );
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Unlink ${integrationNames[integration]} from TerraQuest?`)) performUnlink();
      return;
    }
    Alert.alert(`Unlink ${integrationNames[integration]}?`, 'TerraQuest will remove its stored tokens and request revocation.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unlink', style: 'destructive', onPress: performUnlink },
    ]);
  }

  const button = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={{ minHeight: 48, borderRadius: radii[14], backgroundColor: disabled || loading ? colors.elevated : colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[16] }}
    >
      <Text style={{ color: disabled || loading ? colors.secondary : colors.onAccent, fontWeight: '800', textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );

  const section = (title: string, description: string, integration: Integration, children: ReactNode) => {
    const connection = connections[integration];
    return (
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{title}</Text>
          <Text style={{ color: colors.secondary, lineHeight: 20 }}>{description}</Text>
        </View>
        <Text style={{ color: connection.connected ? colors.accent : colors.secondary, fontSize: 12 }}>
          {connection.connected ? `Connected${connection.email ? ` as ${connection.email}` : ''}` : 'Not connected'}
        </Text>
        {connection.connected
          ? integration === 'calendar' && !connection.scopes?.includes('https://www.googleapis.com/auth/calendar.events')
            ? button('Update Calendar permissions', () => void connect('calendar'))
            : button(`Unlink ${integrationNames[integration]}`, () => unlink(integration))
          : button(`Connect ${integrationNames[integration]}`, () => void connect(integration))}
        {children}
      </View>
    );
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}
    >
      <BrandHeader compact showBack />
      <ScreenIntro
        eyebrow="Account connections"
        title="Google integrations"
        description="Connect only the services you choose. Tokens are stored encrypted by the backend and each connection uses a separate permission."
      />
      <View style={{ borderRadius: radii[16], backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Account security</Text>
        <Text style={{ color: colors.secondary, lineHeight: 20 }}>
          These controls link Google services to your existing TerraQuest account. Google Sign-In is not enabled. The browser callback completes on the API; return to the app and refresh the connection status.
        </Text>
      </View>
      {loading ? <ActivityIndicator accessibilityLabel="Google request in progress" color={colors.accent} /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{error}</Text> : null}
      {message ? <Text accessibilityRole="status" style={{ color: colors.accent }}>{message}</Text> : null}
      {button('Refresh connection status', () => {
        void run(() => authenticatedJson<Connections>('/google/oauth/connections'), setConnections, 'Connection status refreshed.');
      })}
      {section('Calendar', 'Read upcoming events and, only when you request it, add one event for a selected TerraQuest trip. This is not two-way sync.', 'calendar',
        connections.calendar.connected && !connections.calendar.scopes?.includes('https://www.googleapis.com/auth/calendar.events') ? (
          <Text style={{ color: colors.secondary }}>Update Calendar permissions above to enable read and one-event creation.</Text>
        ) : connections.calendar.connected ? (
          <View style={{ gap: spacing[8] }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Create a trip event</Text>
            <Text style={{ color: colors.secondary, fontSize: 12 }}>Select a trip, enter a title, and provide start/end timestamps with a timezone (for example, 2026-12-11T09:00:00+05:30).</Text>
            {trips.length ? trips.map(trip => (
              <Pressable
                key={trip.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: selectedCalendarTripId === trip.id }}
                onPress={() => {
                  setSelectedCalendarTripId(trip.id);
                  setCalendarIdempotencyKey(newIdempotencyKey());
                  setCalendarWriteConfirm(false);
                }}
                style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing[12], borderRadius: radii[12], borderWidth: 1, borderColor: selectedCalendarTripId === trip.id ? colors.accent : colors.border, backgroundColor: selectedCalendarTripId === trip.id ? colors.accentSoft : colors.background }}
              >
                <Text style={{ color: colors.text }}>{trip.name}</Text>
              </Pressable>
            )) : <Text style={{ color: colors.secondary }}>Create a TerraQuest trip before adding a calendar event.</Text>}
            <TextInput
              accessibilityLabel="Calendar event title"
              value={calendarSummary}
              onChangeText={value => {
                setCalendarSummary(value);
                setCalendarIdempotencyKey(newIdempotencyKey());
                setCalendarWriteConfirm(false);
              }}
              placeholder="Event title"
              placeholderTextColor={colors.secondary}
              maxLength={160}
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
            <TextInput
              accessibilityLabel="Calendar event start timestamp"
              value={calendarStartAt}
              onChangeText={value => {
                setCalendarStartAt(value);
                setCalendarIdempotencyKey(newIdempotencyKey());
                setCalendarWriteConfirm(false);
              }}
              placeholder="Start: YYYY-MM-DDTHH:mm:ss±HH:mm"
              placeholderTextColor={colors.secondary}
              autoCapitalize="none"
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
            <TextInput
              accessibilityLabel="Calendar event end timestamp"
              value={calendarEndAt}
              onChangeText={value => {
                setCalendarEndAt(value);
                setCalendarIdempotencyKey(newIdempotencyKey());
                setCalendarWriteConfirm(false);
              }}
              placeholder="End: YYYY-MM-DDTHH:mm:ss±HH:mm"
              placeholderTextColor={colors.secondary}
              autoCapitalize="none"
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
            <TextInput
              accessibilityLabel="Calendar event location"
              value={calendarLocation}
              onChangeText={value => {
                setCalendarLocation(value);
                setCalendarIdempotencyKey(newIdempotencyKey());
                setCalendarWriteConfirm(false);
              }}
              placeholder="Location (optional)"
              placeholderTextColor={colors.secondary}
              maxLength={300}
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: calendarWriteConfirm }} onPress={() => setCalendarWriteConfirm(value => !value)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: calendarWriteConfirm ? colors.accent : colors.secondary, fontSize: 16 }}>{calendarWriteConfirm ? '[x]' : '[ ]'}</Text>
              <Text style={{ color: colors.secondary, flex: 1 }}>I authorize adding this one event to my primary Google Calendar.</Text>
            </Pressable>
            {button('Add event to Google Calendar', () => {
              void run(
                () => authenticatedJson<{ eventId: string; tripId: string; created: boolean }>('/google/oauth/integrations/calendar/events', {
                  method: 'POST',
                  body: JSON.stringify({
                    idempotencyKey: calendarIdempotencyKey,
                    tripId: selectedCalendarTripId,
                    summary: calendarSummary,
                    startAt: calendarStartAt,
                    endAt: calendarEndAt,
                    location: calendarLocation,
                  }),
                }),
                () => {
                  setCalendarIdempotencyKey(newIdempotencyKey());
                  setCalendarWriteConfirm(false);
                },
                result => result.created ? 'Calendar event added.' : 'This event was already added.',
              );
            }, !selectedCalendarTripId || !calendarSummary.trim() || !calendarStartAt || !calendarEndAt || !calendarWriteConfirm)}
            {button('Load upcoming events', () => {
              void run(
                () => authenticatedJson<{ events: CalendarEvent[] }>('/google/oauth/integrations/calendar/sync', { method: 'POST', body: '{}' }),
                result => setEvents(result.events),
                'Calendar events loaded.',
              );
            })}
            {events.map(event => (
              <View key={event.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing[8], gap: 2 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{event.summary || 'Calendar event'}</Text>
                <Text style={{ color: colors.secondary, fontSize: 12 }}>{event.start}{event.end ? ` – ${event.end}` : ''}</Text>
                {event.location ? <Text style={{ color: colors.secondary, fontSize: 12 }}>{event.location}</Text> : null}
              </View>
            ))}
          </View>
        ) : null)}
      {section('Private Drive backup', 'Back up trips, expenses and journal entries to the private Google Drive appData folder. Restore requires a backup file ID and adds a copy to this account.', 'drive',
        connections.drive.connected ? (
          <View style={{ gap: spacing[12] }}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: driveConfirmed }} onPress={() => setDriveConfirmed(value => !value)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: driveConfirmed ? colors.accent : colors.secondary, fontSize: 16 }}>{driveConfirmed ? '[x]' : '[ ]'}</Text>
              <Text style={{ color: colors.secondary, flex: 1 }}>I confirm sending or restoring my travel data.</Text>
            </Pressable>
            {button('Create Drive backup', () => {
              void run(
                () => authenticatedJson<{ fileId: string }>('/google/oauth/integrations/drive/backup', {
                  method: 'POST',
                  body: JSON.stringify({ confirm: driveConfirmed }),
                }),
                result => setBackupFileId(result.fileId),
                'Drive backup created.',
              );
            }, !driveConfirmed)}
            {backupFileId ? <Text selectable style={{ color: colors.secondary }}>Backup file ID: {backupFileId}</Text> : null}
            <TextInput
              accessibilityLabel="Drive backup file ID"
              value={restoreFileId}
              onChangeText={setRestoreFileId}
              placeholder="Paste a TerraQuest backup file ID"
              placeholderTextColor={colors.secondary}
              autoCapitalize="none"
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
            {button('Restore backup', () => {
              void run(
                () => authenticatedJson('/google/oauth/integrations/drive/restore', {
                  method: 'POST',
                  body: JSON.stringify({ fileId: restoreFileId.trim(), confirm: driveConfirmed }),
                }),
                () => undefined,
                'Backup records were restored to this account. Refresh the relevant travel screens.',
              );
            }, !driveConfirmed || !restoreFileId.trim())}
          </View>
        ) : null)}
      {section('Optional Gmail booking review', 'Preview message metadata after consent. Import only a message you select, into a trip you select; no booking facts are inferred.', 'gmail',
        connections.gmail.connected ? (
          <View style={{ gap: spacing[12] }}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: gmailConsent }} onPress={() => setGmailConsent(value => !value)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: gmailConsent ? colors.accent : colors.secondary, fontSize: 16 }}>{gmailConsent ? '[x]' : '[ ]'}</Text>
              <Text style={{ color: colors.secondary, flex: 1 }}>I consent to a one-time Gmail booking preview.</Text>
            </Pressable>
            {button('Preview matching messages', () => {
              void run(
                () => authenticatedJson<{ messages: GmailPreview[] }>('/google/oauth/integrations/gmail/booking-preview', {
                  method: 'POST',
                  body: JSON.stringify({ consent: gmailConsent }),
                }),
                result => {
                  setMessages(result.messages);
                  setSelectedMessageId('');
                  setGmailImportConfirm(false);
                },
                'Gmail preview loaded; no messages were imported.',
              );
            }, !gmailConsent)}
            {messages.map(item => (
              <View key={item.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing[8], gap: 3 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.subject || 'Travel message'}</Text>
                <Text style={{ color: colors.secondary, fontSize: 12 }}>{item.from} · {item.date}</Text>
                <Text style={{ color: colors.secondary }}>{item.snippet}</Text>
                {button(selectedMessageId === item.id ? 'Selected message' : 'Select this message', () => {
                  setSelectedMessageId(item.id);
                  setGmailImportConfirm(false);
                })}
              </View>
            ))}
            {selectedMessageId ? (
              <View style={{ gap: spacing[8] }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Choose the trip for this message</Text>
                {trips.length ? trips.map(trip => (
                  <Pressable
                    key={trip.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: selectedGmailTripId === trip.id }}
                    onPress={() => setSelectedGmailTripId(trip.id)}
                    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing[12], borderRadius: radii[12], borderWidth: 1, borderColor: selectedGmailTripId === trip.id ? colors.accent : colors.border, backgroundColor: selectedGmailTripId === trip.id ? colors.accentSoft : colors.background }}
                  >
                    <Text style={{ color: colors.text }}>{trip.name}</Text>
                  </Pressable>
                )) : <Text style={{ color: colors.secondary }}>Create a TerraQuest trip before importing a booking record.</Text>}
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: gmailImportConfirm }} onPress={() => setGmailImportConfirm(value => !value)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ color: gmailImportConfirm ? colors.accent : colors.secondary, fontSize: 16 }}>{gmailImportConfirm ? '[x]' : '[ ]'}</Text>
                  <Text style={{ color: colors.secondary, flex: 1 }}>I reviewed this selected message and authorize saving its exact metadata to this trip.</Text>
                </Pressable>
                {button('Import selected booking record', () => {
                  void run(
                    () => authenticatedJson<{ imported: boolean; record: GmailBookingRecord }>('/google/oauth/integrations/gmail/booking-import', {
                      method: 'POST',
                      body: JSON.stringify({
                        messageId: selectedMessageId,
                        tripId: selectedGmailTripId,
                        confirm: gmailImportConfirm,
                      }),
                    }),
                    result => {
                      setBookingRecords(current => [result.record, ...current.filter(record => record.id !== result.record.id)]);
                      setSelectedMessageId('');
                      setGmailImportConfirm(false);
                    },
                    result => result.imported ? 'Selected Gmail metadata saved as a reviewable trip booking record.' : 'This message was already imported for the selected trip.',
                  );
                }, !selectedGmailTripId || !gmailImportConfirm)}
              </View>
            ) : null}
            {bookingRecords.length ? (
              <View style={{ gap: spacing[8] }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Imported booking records</Text>
                {bookingRecords.map(record => (
                  <View key={record.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing[8], gap: 3 }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }}>{record.subject || 'Travel message'}</Text>
                    <Text style={{ color: colors.secondary, fontSize: 12 }}>
                      {record.from} · {record.messageDate} · {record.trip?.name ?? trips.find(trip => trip.id === record.tripId)?.name ?? 'Trip'}
                    </Text>
                    <Text style={{ color: colors.secondary }}>{record.snippet}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null)}
    </ScrollView>
  );
}
