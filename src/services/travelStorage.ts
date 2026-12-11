import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from './api/backendApi';
export type SavedPlace = {
  id: string;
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
  tripId?: string;
  category: 'food' | 'accommodation' | 'transport' | 'shopping' | 'entertainment' | 'other';
  amount: number;
  currency: string;
  description: string;
  spentAt: string;
  receiptUrl?: string;
};

const tripKey = (ownerId: string) => `terraquest.trips.v1.${ownerId}`;
const placeKey = (ownerId: string) => `terraquest.places.v1.${ownerId}`;
const packKey = (ownerId: string, code: string) => `terraquest.destination-pack.v1.${ownerId}.${code}`;
const packIndexKey = (ownerId: string) => `terraquest.destination-packs.v1.${ownerId}`;
const queueKey = (ownerId: string) => `terraquest.mutations.v1.${ownerId}`;
const expenseKey = (ownerId: string) => `terraquest.expenses.v1.${ownerId}`;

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
  return readList<Trip>(tripKey(ownerId));
}

export async function saveTrip(ownerId: string, trip: Trip): Promise<Trip[]> {
  const trips = await listTrips(ownerId);
  const updated = [{ ...trip, updatedAt: new Date().toISOString(), id: trip.id || uuid() }, ...trips.filter(item => item.id !== trip.id)];
  await AsyncStorage.setItem(tripKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'trip', 'upsert', updated[0]);
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function deleteTrip(ownerId: string, tripId: string): Promise<Trip[]> {
  const trips = await listTrips(ownerId);
  const updated = trips.filter(trip => trip.id !== tripId);
  await AsyncStorage.setItem(tripKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'trip', 'delete', { id: tripId });
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function listSavedPlaces(ownerId: string): Promise<SavedPlace[]> {
  return readList<SavedPlace>(placeKey(ownerId));
}

export async function savePlace(ownerId: string, place: Omit<SavedPlace, 'id' | 'savedAt'>): Promise<SavedPlace[]> {
  const places = await listSavedPlaces(ownerId);
  const saved: SavedPlace = { ...place, id: uuid(), savedAt: new Date().toISOString() };
  const updated = [saved, ...places];
  await AsyncStorage.setItem(placeKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'saved-place', 'upsert', saved);
  return updated;
}

export async function removePlace(ownerId: string, placeId: string): Promise<SavedPlace[]> {
  const places = await listSavedPlaces(ownerId);
  const updated = places.filter(place => place.id !== placeId);
  await AsyncStorage.setItem(placeKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'saved-place', 'delete', { id: placeId });
  return updated;
}

export async function listExpenses(ownerId: string): Promise<Expense[]> {
  return readList<Expense>(expenseKey(ownerId));
}

export async function saveExpense(ownerId: string, expense: Omit<Expense, 'id'>): Promise<Expense[]> {
  const expenses = await listExpenses(ownerId);
  const saved: Expense = { ...expense, id: uuid(), ...(expense.tripId ? { tripId: expense.tripId } : {}) };
  const updated = [saved, ...expenses];
  await AsyncStorage.setItem(expenseKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'expense', 'upsert', saved);
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function deleteExpense(ownerId: string, expenseId: string): Promise<Expense[]> {
  const expenses = await listExpenses(ownerId);
  const updated = expenses.filter(expense => expense.id !== expenseId);
  await AsyncStorage.setItem(expenseKey(ownerId), JSON.stringify(updated));
  await enqueueMutation(ownerId, 'expense', 'delete', { id: expenseId });
  if (ownerId !== 'guest') await syncMutationQueue(ownerId).catch(() => undefined);
  return updated;
}

export async function saveDestinationPack(ownerId: string, pack: DestinationPack): Promise<DestinationPack[]> {
  await AsyncStorage.setItem(packKey(ownerId, pack.countryCode), JSON.stringify(pack));
  const index = await readList<string>(packIndexKey(ownerId));
  const updatedIndex = Array.from(new Set([pack.countryCode, ...index]));
  await AsyncStorage.setItem(packIndexKey(ownerId), JSON.stringify(updatedIndex));
  return listDestinationPacks(ownerId);
}

export async function listDestinationPacks(ownerId: string): Promise<DestinationPack[]> {
  const codes = await readList<string>(packIndexKey(ownerId));
  const packs = await Promise.all(codes.map(async code => {
    const stored = await AsyncStorage.getItem(packKey(ownerId, code));
    if (!stored) return null;
    try {
      return JSON.parse(stored) as DestinationPack;
    } catch {
      return null;
    }
  }));
  return packs.filter((pack): pack is DestinationPack => !!pack);
}

export async function deleteDestinationPack(ownerId: string, countryCode: string): Promise<DestinationPack[]> {
  await AsyncStorage.removeItem(packKey(ownerId, countryCode));
  const index = await readList<string>(packIndexKey(ownerId));
  await AsyncStorage.setItem(packIndexKey(ownerId), JSON.stringify(index.filter(code => code !== countryCode)));
  return listDestinationPacks(ownerId);
}

export async function enqueueMutation(
  ownerId: string,
  entity: MutationQueueItem['entity'],
  operation: MutationQueueItem['operation'],
  payload: unknown,
): Promise<void> {
  const queue = await readList<MutationQueueItem>(queueKey(ownerId));
  const item: MutationQueueItem = {
    id: uuid(),
    entity,
    operation,
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(queueKey(ownerId), JSON.stringify([item, ...queue]));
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
          await authenticatedJson(`/travel/trips/${String(payload.id)}`, { method: 'DELETE' });
        } else {
          await authenticatedJson('/travel/trips', {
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
        }
      } else if (mutation.entity === 'expense') {
        const payload = mutation.payload as Partial<Expense>;
        if (mutation.operation === 'delete') {
          await authenticatedJson(`/travel/expenses/${String(payload.id)}`, { method: 'DELETE' });
        } else {
          await authenticatedJson('/travel/expenses', {
            method: 'POST',
            body: JSON.stringify({
              category: payload.category,
              amount: payload.amount,
              currency: payload.currency,
              description: payload.description,
              spentAt: payload.spentAt,
            }),
          });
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
