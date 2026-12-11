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
  name: string;
  category: string;
  address?: string;
  latitude: number;
  longitude: number;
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
  itinerary: Trip[];
  exchangeRates: Record<string, number>;
  weather?: { data: unknown; fetchedAt: string };
  phrases: { category: string; source: string; translated: string }[];
  emergencyContacts: { label: string; number: string }[];
  culturalNotes: string[];
  downloadedAt: string;
  expiresAt: string;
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
  tripId?: string;
  category: 'food' | 'accommodation' | 'transport' | 'shopping' | 'entertainment' | 'other';
  amount: number;
  currency: string;
  description: string;
  spentAt: string;
  receiptUrl?: string;
};

const queueKey = (ownerId: string) => `terraquest.mutations.v1.${ownerId}`;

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
  return readPlaces(ownerId);
}

export async function savePlace(ownerId: string, place: Omit<SavedPlace, 'id' | 'savedAt'>): Promise<SavedPlace[]> {
  const places = await listSavedPlaces(ownerId);
  const saved: SavedPlace = { ...place, id: uuid(), savedAt: new Date().toISOString() };
  const updated = [saved, ...places];
  await writePlace(ownerId, saved);
  await enqueueMutation(ownerId, 'saved-place', 'upsert', saved);
  return updated;
}

export async function removePlace(ownerId: string, placeId: string): Promise<SavedPlace[]> {
  const places = await listSavedPlaces(ownerId);
  const place = places.find(item => item.id === placeId);
  const updated = places.filter(place => place.id !== placeId);
  await deletePlaceRecord(ownerId, placeId);
  await enqueueMutation(ownerId, 'saved-place', 'delete', { id: placeId, remoteId: place?.remoteId });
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
  return readPacks(ownerId);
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
    ? payload as { id: string }
    : null;
  const deduplicated = payloadRecord
    ? queue.filter(item => !(item.entity === entity && item.operation === operation &&
      typeof item.payload === 'object' && item.payload !== null && 'id' in item.payload &&
      (item.payload as { id: string }).id === payloadRecord.id))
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
  return readList<MutationQueueItem>(queueKey(ownerId));
}

export async function removeMutation(ownerId: string, mutationId: string): Promise<void> {
  const queue = await readMutationQueue(ownerId);
  await AsyncStorage.setItem(queueKey(ownerId), JSON.stringify(queue.filter(item => item.id !== mutationId)));
}

export async function syncMutationQueue(ownerId: string): Promise<number> {
  if (ownerId === 'guest') return 0;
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
                accommodation: {},
                transport: {},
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
                accommodation: {},
                transport: {},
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
          }
        } else {
          const response = payload.remoteId
            ? await authenticatedJson<{ id: string }>(`/travel/expenses/${payload.remoteId}`, {
              method: 'PATCH',
              body: JSON.stringify({
                category: payload.category,
                amount: payload.amount,
                currency: payload.currency,
                description: payload.description,
                spentAt: payload.spentAt,
              }),
            })
            : await authenticatedJson<{ id: string }>('/travel/expenses', {
              method: 'POST',
              body: JSON.stringify({
                category: payload.category,
                amount: payload.amount,
                currency: payload.currency,
                description: payload.description,
                spentAt: payload.spentAt,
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
        if (mutation.operation === 'delete') {
          if (payload.remoteId) {
            await authenticatedJson(`/travel/places/${payload.remoteId}`, { method: 'DELETE' });
          }
        } else {
          const response = await authenticatedJson<{ id: string }>('/travel/places', {
            method: 'POST',
            body: JSON.stringify({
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
