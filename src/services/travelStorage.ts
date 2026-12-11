import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from './api/backendApi';
import {
  deleteExpenseRecord,
  deletePackRecord,
  deletePlaceRecord,
  deleteTripRecord,
  readExpenses,
  readPacks,
  readPlaces,
  readTrips,
  writeExpense,
  writePack,
  writePlace,
  writeTrip,
} from './repositories/travelRepository';
export type SavedPlace = {
  id: string;
  remoteId?: string;
  provider?: 'google' | 'user';
  placeId?: string;
  countryCode?: string;
  name: string;
  category: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  rating?: number;
  savedAt: string;
};

export type Trip = {
  id: string;
  remoteId?: string;
  name: string;
  countryCodes: string[];
  startDate: string;
  endDate: string;
  travellers: number;
  budget: number;
  currency: string;
  accommodation: string;
  transport: string;
  notes: string;
  activities: { id: string; day: number; title: string; completed: boolean }[];
  savedPlaceIds: string[];
  updatedAt: string;
};

export type DestinationPack = {
  countryCode: string;
  countrySnapshot: unknown;
  savedPlaces: SavedPlace[];
  savedGooglePlaceIds?: string[];
  itinerary: Trip[];
  exchangeRates: Record<string, number>;
  exchangeRatesBase?: string;
  exchangeRatesUpdatedAt?: string;
  weather?: { data: unknown; fetchedAt: string };
  phrases: { category: string; source: string; translated?: string }[];
  emergencyContacts: { label: string; number: string }[];
  culturalNotes: string[];
  downloadedAt: string;
  expiresAt: string;
};

export type ExchangeRateSnapshot = {
  base: string;
  date: string;
  fetchedAt: string;
  rates: Record<string, number>;
};

export type MutationQueueItem = {
  id: string;
  entity: 'trip' | 'expense' | 'saved-place';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
  attempts: number;
  nextAttemptAt: string;
};

export type Expense = {
  id: string;
  remoteId?: string;
  tripId?: string | null;
  category: 'food' | 'accommodation' | 'transport' | 'shopping' | 'entertainment' | 'other';
  amount: number;
  currency: string;
  description: string;
  spentAt: string;
  receiptUrl?: string;
};

export type LastKnownLocation = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
  city?: string;
  region?: string;
  country?: string;
};

export type EmergencyContactRecord = { id: string; label: string; phone: string };
export type TravelJournalEntry = {
  id: string;
  title: string;
  body: string;
  visitedAt: string;
};

const queueKey = (ownerId: string) => `terraquest.mutations.v1.${ownerId}`;
const lastKnownLocationKey = (ownerId: string) => `terraquest.last-known-location.v1.${ownerId}`;
const emergencyContactsKey = (ownerId: string) => `terraquest.guardian.contacts.v1.${ownerId}`;
const journalEntriesKey = (ownerId: string) => `terraquest.passport.entries.v1.${ownerId}`;
const exchangeRatesKey = (ownerId: string, base: string) => `terraquest.exchange-rates.v1.${ownerId}.${base}`;
const savedPlaceCleanupNoticeKey = (ownerId: string) => `terraquest.saved-place-cleanup-notice.v1.${ownerId}`;
const synchronizationTasks = new Map<string, Promise<number>>();

function uuid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

async function readList<T>(key: string): Promise<T[]> {
  const stored = await AsyncStorage.getItem(key);
  if (!stored) return [];
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
}

export async function listTrips(ownerId: string): Promise<Trip[]> {
  return readTrips(ownerId);
}

export async function saveTrip(ownerId: string, trip: Trip): Promise<Trip[]> {
  const trips = await listTrips(ownerId);
  const saved = { ...trip, updatedAt: new Date().toISOString(), id: trip.id || uuid() };
  const updated = [saved, ...trips.filter(item => item.id !== trip.id)];
  await writeTrip(ownerId, saved);
  await enqueueMutation(ownerId, 'trip', 'upsert', saved);
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function deleteTrip(ownerId: string, tripId: string): Promise<Trip[]> {
  const trips = await listTrips(ownerId);
  const trip = trips.find(item => item.id === tripId);
  const updated = trips.filter(trip => trip.id !== tripId);
  await deleteTripRecord(ownerId, tripId);
  await enqueueMutation(ownerId, 'trip', 'delete', { id: tripId, remoteId: trip?.remoteId });
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function listSavedPlaces(ownerId: string): Promise<SavedPlace[]> {
  const places = await readPlaces(ownerId);
  const retained: SavedPlace[] = [];
  let legacyRemoteRecordsRemoved = false;
  let legacySnapshotsSanitized = false;
  for (const place of places) {
    if (!place.provider) {
      legacySnapshotsSanitized = true;
      if (place.remoteId) {
        await enqueueMutation(ownerId, 'saved-place', 'delete', {
          id: place.id,
          remoteId: place.remoteId,
          provider: 'google',
        });
        legacyRemoteRecordsRemoved = true;
      }
      await deletePlaceRecord(ownerId, place.id);
      continue;
    }
    if (place.provider === 'google') {
      if (!place.placeId) {
        await deletePlaceRecord(ownerId, place.id);
        continue;
      }
      const reference: SavedPlace = {
        id: place.id,
        provider: 'google',
        placeId: place.placeId,
        ...(place.countryCode && /^[A-Z]{3}$/.test(place.countryCode) ? { countryCode: place.countryCode } : {}),
        name: 'Saved Google place',
        category: 'saved_google_place',
        savedAt: place.savedAt,
      };
      if (JSON.stringify(place) !== JSON.stringify(reference)) {
        await writePlace(ownerId, reference);
        legacySnapshotsSanitized = true;
      }
      retained.push(reference);
      continue;
    }
    retained.push(place);
  }
  if (legacySnapshotsSanitized) await AsyncStorage.setItem(savedPlaceCleanupNoticeKey(ownerId), 'true');
  if (legacyRemoteRecordsRemoved && ownerId !== 'guest') {
    await syncMutationQueue(ownerId).catch(() => undefined);
  }
  return retained;
}

export async function consumeSavedPlaceCleanupNotice(ownerId: string): Promise<boolean> {
  const notice = await AsyncStorage.getItem(savedPlaceCleanupNoticeKey(ownerId));
  if (!notice) return false;
  await AsyncStorage.removeItem(savedPlaceCleanupNoticeKey(ownerId));
  return true;
}

export async function savePlace(ownerId: string, place: Omit<SavedPlace, 'id' | 'savedAt'>): Promise<SavedPlace[]> {
  const normalizedPlace = place.provider === 'google'
    ? normalizeGooglePlace(place)
    : place;
  const places = await listSavedPlaces(ownerId);
  const existing = normalizedPlace.provider === 'google' && normalizedPlace.placeId
    ? places.find(item => item.provider === 'google' && item.placeId === normalizedPlace.placeId)
    : places.find(item =>
      item.name.trim().toLowerCase() === normalizedPlace.name.trim().toLowerCase() &&
      item.latitude === normalizedPlace.latitude &&
      item.longitude === normalizedPlace.longitude,
    );
  const saved: SavedPlace = {
    ...normalizedPlace,
    id: existing?.id ?? uuid(),
    ...(existing?.remoteId ? { remoteId: existing.remoteId } : {}),
    savedAt: existing?.savedAt ?? new Date().toISOString(),
  };
  const updated = [saved, ...places.filter(item => item.id !== saved.id)];
  await writePlace(ownerId, saved);
  if (saved.provider !== 'google') await enqueueMutation(ownerId, 'saved-place', 'upsert', saved);
  return updated;
}

function normalizeGooglePlace(place: Omit<SavedPlace, 'id' | 'savedAt'>): Omit<SavedPlace, 'id' | 'savedAt'> {
  const placeId = place.placeId?.trim();
  if (!placeId) throw new Error('A Google place reference requires a provider Place ID.');
  return {
    provider: 'google',
    placeId,
    ...(place.countryCode && /^[A-Z]{3}$/.test(place.countryCode) ? { countryCode: place.countryCode } : {}),
    name: 'Saved Google place',
    category: 'saved_google_place',
  };
}

export async function removePlace(ownerId: string, placeId: string): Promise<SavedPlace[]> {
  const places = await listSavedPlaces(ownerId);
  const place = places.find(item => item.id === placeId);
  const updated = places.filter(place => place.id !== placeId);
  await deletePlaceRecord(ownerId, placeId);
  if (place?.provider !== 'google') {
    await enqueueMutation(ownerId, 'saved-place', 'delete', { id: placeId, remoteId: place?.remoteId });
  }
  return updated;
}

export async function listExpenses(ownerId: string): Promise<Expense[]> {
  return readExpenses(ownerId);
}

export async function saveExpense(ownerId: string, expense: Omit<Expense, 'id'>): Promise<Expense[]> {
  const expenses = await listExpenses(ownerId);
  const saved: Expense = { ...expense, id: uuid(), ...(expense.tripId ? { tripId: expense.tripId } : {}) };
  const updated = [saved, ...expenses];
  await writeExpense(ownerId, saved);
  await enqueueMutation(ownerId, 'expense', 'upsert', saved);
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function deleteExpense(ownerId: string, expenseId: string): Promise<Expense[]> {
  const expenses = await listExpenses(ownerId);
  const expense = expenses.find(item => item.id === expenseId);
  const updated = expenses.filter(expense => expense.id !== expenseId);
  await deleteExpenseRecord(ownerId, expenseId);
  await enqueueMutation(ownerId, 'expense', 'delete', { id: expenseId, remoteId: expense?.remoteId });
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function updateExpense(ownerId: string, expense: Expense): Promise<Expense[]> {
  const expenses = await listExpenses(ownerId);
  const updated = [
    expense,
    ...expenses.filter(item => item.id !== expense.id),
  ];
  await writeExpense(ownerId, expense);
  await enqueueMutation(ownerId, 'expense', 'upsert', expense);
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function saveDestinationPack(ownerId: string, pack: DestinationPack): Promise<DestinationPack[]> {
  await writePack(ownerId, pack);
  return listDestinationPacks(ownerId);
}

export async function listDestinationPacks(ownerId: string): Promise<DestinationPack[]> {
  const packs = await readPacks(ownerId);
  let removedLegacyPlaceSnapshots = false;
  const sanitized: DestinationPack[] = [];
  for (const pack of packs) {
    const savedGooglePlaceIds = Array.from(new Set([
      ...(pack.savedGooglePlaceIds ?? []),
      ...pack.savedPlaces.flatMap(place =>
        place.provider === 'google' &&
        place.placeId &&
        place.countryCode === pack.countryCode
          ? [place.placeId]
          : [],
      ),
    ]));
    const savedPlaces = pack.savedPlaces.filter(place => place.provider === 'user');
    if (savedPlaces.length !== pack.savedPlaces.length) removedLegacyPlaceSnapshots = true;
    const updated = { ...pack, savedPlaces, savedGooglePlaceIds };
    if (JSON.stringify(pack) !== JSON.stringify(updated)) await writePack(ownerId, updated);
    sanitized.push(updated);
  }
  if (removedLegacyPlaceSnapshots) await AsyncStorage.setItem(savedPlaceCleanupNoticeKey(ownerId), 'true');
  return sanitized;
}

export async function saveLastKnownLocation(ownerId: string, location: LastKnownLocation): Promise<void> {
  if (!Number.isFinite(location.latitude) || location.latitude < -90 || location.latitude > 90 ||
      !Number.isFinite(location.longitude) || location.longitude < -180 || location.longitude > 180 ||
      !Number.isFinite(location.timestamp)) {
    throw new Error('Cannot save an invalid location.');
  }
  await AsyncStorage.setItem(lastKnownLocationKey(ownerId), JSON.stringify(location));
}

export async function getLastKnownLocation(ownerId: string): Promise<LastKnownLocation | null> {
  const stored = await AsyncStorage.getItem(lastKnownLocationKey(ownerId));
  if (!stored) return null;
  try {
    const location: unknown = JSON.parse(stored);
    if (typeof location !== 'object' || location === null) return null;
    const value = location as Partial<LastKnownLocation>;
    if (typeof value.latitude !== 'number' || value.latitude < -90 || value.latitude > 90 ||
        typeof value.longitude !== 'number' || value.longitude < -180 || value.longitude > 180 ||
        typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp)) return null;
    return {
      latitude: value.latitude,
      longitude: value.longitude,
      accuracy: typeof value.accuracy === 'number' && Number.isFinite(value.accuracy) ? value.accuracy : null,
      timestamp: value.timestamp,
      ...(typeof value.city === 'string' ? { city: value.city } : {}),
      ...(typeof value.region === 'string' ? { region: value.region } : {}),
      ...(typeof value.country === 'string' ? { country: value.country } : {}),
    };
  } catch {
    return null;
  }
}

export async function saveExchangeRateSnapshot(ownerId: string, snapshot: ExchangeRateSnapshot): Promise<void> {
  const normalized = { ...snapshot, base: snapshot.base.toUpperCase() };
  await AsyncStorage.setItem(exchangeRatesKey(ownerId, normalized.base), JSON.stringify(normalized));
}

export async function getExchangeRateSnapshot(ownerId: string, base: string): Promise<ExchangeRateSnapshot | null> {
  const stored = await AsyncStorage.getItem(exchangeRatesKey(ownerId, base.toUpperCase()));
  if (!stored) return null;
  try {
    const snapshot: unknown = JSON.parse(stored);
    if (!snapshot || typeof snapshot !== 'object') return null;
    const value = snapshot as Partial<ExchangeRateSnapshot>;
    if (
      value.base !== base.toUpperCase() ||
      typeof value.date !== 'string' ||
      typeof value.fetchedAt !== 'string' ||
      !value.rates ||
      typeof value.rates !== 'object' ||
      Array.isArray(value.rates) ||
      Object.values(value.rates).some(rate => typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0)
    ) return null;
    return value as ExchangeRateSnapshot;
  } catch {
    return null;
  }
}

export async function listEmergencyContacts(ownerId: string): Promise<EmergencyContactRecord[]> {
  return readList<EmergencyContactRecord>(emergencyContactsKey(ownerId));
}

export async function saveEmergencyContact(ownerId: string, contact: EmergencyContactRecord): Promise<EmergencyContactRecord[]> {
  const contacts = await listEmergencyContacts(ownerId);
  const updated = [contact, ...contacts.filter(item => item.id !== contact.id)];
  await AsyncStorage.setItem(emergencyContactsKey(ownerId), JSON.stringify(updated));
  return updated;
}

export async function listJournalEntries(ownerId: string): Promise<TravelJournalEntry[]> {
  return readList<TravelJournalEntry>(journalEntriesKey(ownerId));
}

export async function saveJournalEntry(ownerId: string, entry: TravelJournalEntry): Promise<TravelJournalEntry[]> {
  const entries = await listJournalEntries(ownerId);
  const updated = [entry, ...entries.filter(item => item.id !== entry.id)];
  await AsyncStorage.setItem(journalEntriesKey(ownerId), JSON.stringify(updated));
  return updated;
}

export async function deleteEmergencyContact(ownerId: string, contactId: string): Promise<EmergencyContactRecord[]> {
  const updated = (await listEmergencyContacts(ownerId)).filter(contact => contact.id !== contactId);
  await AsyncStorage.setItem(emergencyContactsKey(ownerId), JSON.stringify(updated));
  return updated;
}

export async function deleteJournalEntry(ownerId: string, entryId: string): Promise<TravelJournalEntry[]> {
  const updated = (await listJournalEntries(ownerId)).filter(entry => entry.id !== entryId);
  await AsyncStorage.setItem(journalEntriesKey(ownerId), JSON.stringify(updated));
  return updated;
}

export async function deleteDestinationPack(ownerId: string, countryCode: string): Promise<DestinationPack[]> {
  await deletePackRecord(ownerId, countryCode);
  return listDestinationPacks(ownerId);
}

export async function enqueueMutation(
  ownerId: string,
  entity: MutationQueueItem['entity'],
  operation: MutationQueueItem['operation'],
  payload: unknown,
): Promise<void> {
  const queue = await readList<MutationQueueItem>(queueKey(ownerId));
  const payloadRecord = typeof payload === 'object' && payload !== null && 'id' in payload
    ? payload as { id: string; remoteId?: string }
    : null;
  const deduplicated = payloadRecord
    ? queue.filter(item => !(
      item.entity === entity &&
      typeof item.payload === 'object' &&
      item.payload !== null &&
      'id' in item.payload &&
      (item.payload as { id: string }).id === payloadRecord.id
    ))
    : queue;
  const item: MutationQueueItem = {
    id: uuid(),
    entity,
    operation,
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(queueKey(ownerId), JSON.stringify([item, ...deduplicated]));
}

export async function readMutationQueue(ownerId: string): Promise<MutationQueueItem[]> {
  return (await readList<MutationQueueItem>(queueKey(ownerId)))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export async function removeMutation(ownerId: string, mutationId: string): Promise<void> {
  const queue = await readMutationQueue(ownerId);
  await AsyncStorage.setItem(queueKey(ownerId), JSON.stringify(queue.filter(item => item.id !== mutationId)));
}

export async function syncMutationQueue(ownerId: string): Promise<number> {
  if (ownerId === 'guest') return 0;
  const active = synchronizationTasks.get(ownerId);
  if (active) return active;
  const task = performMutationQueueSync(ownerId);
  synchronizationTasks.set(ownerId, task);
  try {
    return await task;
  } finally {
    if (synchronizationTasks.get(ownerId) === task) synchronizationTasks.delete(ownerId);
  }
}

async function performMutationQueueSync(ownerId: string): Promise<number> {
  const queue = await readMutationQueue(ownerId);
  let synced = 0;
  for (const mutation of queue) {
    if (new Date(mutation.nextAttemptAt).getTime() > Date.now()) continue;
    try {
      if (mutation.entity === 'trip') {
        const payload = mutation.payload as Partial<Trip>;
        if (mutation.operation === 'delete') {
          if (payload.remoteId) {
            await authenticatedJson(`/travel/trips/${String(payload.remoteId)}`, { method: 'DELETE' });
          } else if (payload.id) {
            await authenticatedJson(`/travel/trips/client/${encodeURIComponent(payload.id)}`, { method: 'DELETE' });
          }
        } else {
          const response = payload.remoteId
            ? await authenticatedJson<{ id: string }>(`/travel/trips/${payload.remoteId}`, {
              method: 'PATCH',
              body: JSON.stringify({
                name: payload.name,
                countryCodes: payload.countryCodes ?? [],
                startDate: payload.startDate,
                endDate: payload.endDate,
                travellers: payload.travellers ?? 1,
                budget: payload.budget ?? 0,
                currency: payload.currency ?? 'USD',
                clientMutationId: payload.id,
                accommodation: payload.accommodation ? { details: payload.accommodation } : {},
                activities: (payload.activities ?? []).map((activity, position) => ({
                  clientId: activity.id,
                  day: activity.day,
                  title: activity.title,
                  completed: activity.completed,
                  position,
                })),
                transport: payload.transport ? { details: payload.transport } : {},
                notes: payload.notes ?? '',
              }),
            })
            : await authenticatedJson<{ id: string }>('/travel/trips', {
              method: 'POST',
              body: JSON.stringify({
                name: payload.name,
                countryCodes: payload.countryCodes ?? [],
                startDate: payload.startDate,
                endDate: payload.endDate,
                travellers: payload.travellers ?? 1,
                budget: payload.budget ?? 0,
                currency: payload.currency ?? 'USD',
                clientMutationId: payload.id,
                accommodation: payload.accommodation ? { details: payload.accommodation } : {},
                activities: (payload.activities ?? []).map((activity, position) => ({
                  clientId: activity.id,
                  day: activity.day,
                  title: activity.title,
                  completed: activity.completed,
                  position,
                })),
                transport: payload.transport ? { details: payload.transport } : {},
                notes: payload.notes ?? '',
              }),
            });
          if (!payload.remoteId && response.id) {
            const trips = await readTrips(ownerId);
            const trip = trips.find(item => item.id === payload.id);
            if (trip) await writeTrip(ownerId, { ...trip, remoteId: response.id });
          }
        }
      } else if (mutation.entity === 'expense') {
        const payload = mutation.payload as Partial<Expense>;
        if (mutation.operation === 'delete') {
          if (payload.remoteId) {
            await authenticatedJson(`/travel/expenses/${String(payload.remoteId)}`, { method: 'DELETE' });
          } else if (payload.id) {
            await authenticatedJson(`/travel/expenses/client/${encodeURIComponent(payload.id)}`, { method: 'DELETE' });
          }
        } else {
          const serverTripId = payload.tripId
            ? await resolveServerTripId(ownerId, payload.tripId)
            : null;
          const response = payload.remoteId
            ? await authenticatedJson<{ id: string }>(`/travel/expenses/${payload.remoteId}`, {
              method: 'PATCH',
              body: JSON.stringify({
                category: payload.category,
                tripId: serverTripId,
                amount: payload.amount,
                currency: payload.currency,
                description: payload.description,
                spentAt: payload.spentAt,
                clientMutationId: payload.id,
              }),
            })
            : await authenticatedJson<{ id: string }>('/travel/expenses', {
              method: 'POST',
              body: JSON.stringify({
                category: payload.category,
                ...(serverTripId ? { tripId: serverTripId } : {}),
                amount: payload.amount,
                currency: payload.currency,
                description: payload.description,
                spentAt: payload.spentAt,
                clientMutationId: payload.id,
              }),
            });
          if (response.id) {
            const expenses = await readExpenses(ownerId);
            const expense = expenses.find(item => item.id === payload.id);
            if (expense) await writeExpense(ownerId, { ...expense, remoteId: response.id });
          }
        }
      } else if (mutation.entity === 'saved-place') {
        const payload = mutation.payload as Partial<SavedPlace>;
        if (payload.provider === 'google' || !payload.provider) {
          if (mutation.operation === 'delete' && payload.remoteId) {
            await authenticatedJson(`/travel/places/${payload.remoteId}`, { method: 'DELETE' });
          }
          await removeMutation(ownerId, mutation.id);
          synced += 1;
          continue;
        }
        if (mutation.operation === 'delete') {
          if (payload.remoteId) {
            await authenticatedJson(`/travel/places/${payload.remoteId}`, { method: 'DELETE' });
          } else if (payload.id) {
            await authenticatedJson(`/travel/places/client/${encodeURIComponent(payload.id)}`, { method: 'DELETE' });
          }
        } else {
          const response = await authenticatedJson<{ id: string }>('/travel/places', {
            method: 'POST',
            body: JSON.stringify({
              clientMutationId: payload.id,
              name: payload.name,
              category: payload.category,
              ...(payload.address ? { address: payload.address } : {}),
              latitude: payload.latitude,
              longitude: payload.longitude,
              ...(typeof payload.rating === 'number' ? { rating: payload.rating } : {}),
            }),
          });
          if (response.id) {
            const places = await readPlaces(ownerId);
            const place = places.find(item => item.id === payload.id);
            if (place) await writePlace(ownerId, { ...place, remoteId: response.id });
          }
        }
      }
      await removeMutation(ownerId, mutation.id);
      synced += 1;
    } catch {
      const delay = Math.min(60_000, 1000 * 2 ** Math.min(mutation.attempts, 6));
      const updated = await readMutationQueue(ownerId);
      await AsyncStorage.setItem(queueKey(ownerId), JSON.stringify(updated.map(item =>
        item.id === mutation.id
          ? { ...item, attempts: item.attempts + 1, nextAttemptAt: new Date(Date.now() + delay).toISOString() }
          : item,
      )));
    }
  }
  return synced;
}

async function resolveServerTripId(ownerId: string, localOrRemoteId: string): Promise<string> {
  const trips = await readTrips(ownerId);
  const trip = trips.find(item => item.id === localOrRemoteId || item.remoteId === localOrRemoteId);
  if (!trip) {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(localOrRemoteId)) {
      return localOrRemoteId;
    }
    throw new Error('The linked local trip is unavailable; this expense cannot be synchronized yet.');
  }
  if (!trip.remoteId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trip.id)) {
    return trip.id;
  }
  if (!trip.remoteId) throw new Error('The linked trip must synchronize before this expense.');
  return trip.remoteId;
}
