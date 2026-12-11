import type { DestinationPack, Expense, SavedPlace, Trip } from '../travelStorage';

const DATABASE_NAME = 'terraquest';
const DATABASE_VERSION = 4;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('travel_trips')) db.createObjectStore('travel_trips', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('travel_expenses')) db.createObjectStore('travel_expenses', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('travel_places')) db.createObjectStore('travel_places', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('destination_packs')) db.createObjectStore('destination_packs', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open IndexedDB'));
  });
}

async function readStore<T>(storeName: 'travel_trips' | 'travel_expenses' | 'travel_places' | 'destination_packs', ownerId: string): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => {
      const prefix = `${ownerId}:`;
      resolve((request.result as { key: string; payload: T }[])
        .filter(row => row.key.startsWith(prefix))
        .map(row => row.payload));
      db.close();
    };
    request.onerror = () => { db.close(); reject(request.error ?? new Error(`Unable to read ${storeName}`)); };
  });
}

async function putStore(storeName: 'travel_trips' | 'travel_expenses' | 'travel_places' | 'destination_packs', key: string, payload: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put({ key, payload });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error(`Unable to write ${storeName}`)); };
  });
}

async function deleteStore(storeName: 'travel_trips' | 'travel_expenses' | 'travel_places' | 'destination_packs', key: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).delete(key);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error(`Unable to delete ${storeName}`)); };
  });
}

export const readTrips = (ownerId: string) => readStore<Trip>('travel_trips', ownerId);
export const writeTrip = (ownerId: string, trip: Trip) => putStore('travel_trips', `${ownerId}:${trip.id}`, trip);
export const deleteTripRecord = (ownerId: string, tripId: string) => deleteStore('travel_trips', `${ownerId}:${tripId}`);
export const readExpenses = (ownerId: string) => readStore<Expense>('travel_expenses', ownerId);
export const writeExpense = (ownerId: string, expense: Expense) => putStore('travel_expenses', `${ownerId}:${expense.id}`, expense);
export const deleteExpenseRecord = (ownerId: string, expenseId: string) => deleteStore('travel_expenses', `${ownerId}:${expenseId}`);
export const readPlaces = (ownerId: string) => readStore<SavedPlace>('travel_places', ownerId);
export const writePlace = (ownerId: string, place: SavedPlace) => putStore('travel_places', `${ownerId}:${place.id}`, place);
export const deletePlaceRecord = (ownerId: string, placeId: string) => deleteStore('travel_places', `${ownerId}:${placeId}`);
export const readPacks = (ownerId: string) => readStore<DestinationPack>('destination_packs', ownerId);
export const writePack = (ownerId: string, pack: DestinationPack) => putStore('destination_packs', `${ownerId}:${pack.countryCode}`, pack);
export const deletePackRecord = (ownerId: string, countryCode: string) => deleteStore('destination_packs', `${ownerId}:${countryCode}`);
