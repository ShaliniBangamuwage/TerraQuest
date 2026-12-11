import type { RestCountry } from '../api/restCountries';

export type CachedCountry = {
  code: string;
  payload: unknown;
  updated_at: string;
};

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
      if (!db.objectStoreNames.contains('countries')) db.createObjectStore('countries', { keyPath: 'code' });
      if (!db.objectStoreNames.contains('favourites')) db.createObjectStore('favourites', { keyPath: 'country_code' });
      if (!db.objectStoreNames.contains('collections')) db.createObjectStore('collections', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('travel_trips')) db.createObjectStore('travel_trips', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('travel_expenses')) db.createObjectStore('travel_expenses', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('travel_places')) db.createObjectStore('travel_places', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('destination_packs')) db.createObjectStore('destination_packs', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open IndexedDB'));
  });
}

export async function readCachedCountries(): Promise<CachedCountry[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('countries', 'readonly');
    const request = transaction.objectStore('countries').getAll();
    request.onsuccess = () => {
      resolve(request.result as CachedCountry[]);
      db.close();
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error('Unable to read cached countries'));
    };
  });
}

export async function writeCachedCountries(countries: CachedCountry[]): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('countries', 'readwrite');
    const store = transaction.objectStore('countries');
    store.clear();
    countries.forEach(country => store.put(country));
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error ?? new Error('Unable to cache countries'));
    };
  });
}

export async function clearCachedCountries(): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('countries', 'readwrite');
      transaction.objectStore('countries').clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Unable to clear cached countries'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Country cache clearing was aborted'));
    });
  } finally {
    db.close();
  }
}

function scopedKey(ownerId: string, value: string): string {
  return `${ownerId}:${value}`;
}

export async function readFavourites(ownerId: string): Promise<CachedCountry[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('favourites', 'readonly').objectStore('favourites').getAll();
    request.onsuccess = () => {
      const rows = request.result as {
        country_code: string;
        country_snapshot: RestCountry;
        created_at: string;
      }[];
      const prefix = `${ownerId}:`;
      resolve(rows
        .filter(row => row.country_code.startsWith(prefix) && !isFavouriteTombstone(row.country_snapshot))
        .map(row => ({
          code: row.country_code.slice(prefix.length),
          payload: row.country_snapshot,
          updated_at: row.created_at,
        })));
      db.close();
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error('Unable to read favourites'));
    };
  });
}

function isFavouriteTombstone(value: unknown): boolean {
  return typeof value === 'object' && value !== null && '__deleted' in value && value.__deleted === true;
}

export async function readFavouriteTombstones(ownerId: string): Promise<string[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('favourites', 'readonly').objectStore('favourites').getAll();
    request.onsuccess = () => {
      const prefix = `${ownerId}:`;
      const rows = request.result as { country_code: string; country_snapshot: unknown }[];
      resolve(rows
        .filter(row => row.country_code.startsWith(prefix) && isFavouriteTombstone(row.country_snapshot))
        .map(row => row.country_code.slice(prefix.length)));
      db.close();
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error('Unable to read pending favourite removals'));
    };
  });
}

export async function writeFavourite(ownerId: string, country: CachedCountry): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('favourites', 'readwrite');
    transaction.objectStore('favourites').put({ country_code: scopedKey(ownerId, country.code), country_snapshot: country.payload, created_at: country.updated_at });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save favourite'));
  });
  db.close();
}

export async function removeFavourite(ownerId: string, code: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('favourites', 'readwrite');
    transaction.objectStore('favourites').delete(scopedKey(ownerId, code));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to remove favourite'));
  });
  db.close();
}

export async function writeFavouriteTombstone(ownerId: string, code: string, updatedAt: string): Promise<void> {
  await writeFavourite(ownerId, {
    code,
    payload: { __deleted: true },
    updated_at: updatedAt,
  });
}

export type CountryCollection = {
  id: string;
  remoteId?: string;
  name: string;
  countryCodes: string[];
  pendingRemovedCodes?: string[];
  pendingName?: string | undefined;
  updatedAt: string;
};

export async function readCollections(ownerId: string): Promise<CountryCollection[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('collections', 'readonly').objectStore('collections').getAll();
    request.onsuccess = () => {
      const prefix = `${ownerId}:`;
      resolve((request.result as CountryCollection[])
        .filter(collection => collection.id.startsWith(prefix))
        .map(collection => ({ ...collection, pendingRemovedCodes: collection.pendingRemovedCodes ?? [] })));
      db.close();
    };
    request.onerror = () => {
      db.close();
      reject(request.error ?? new Error('Unable to read collections'));
    };
  });
}

export async function saveCollection(collection: CountryCollection): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('collections', 'readwrite');
    transaction.objectStore('collections').put(collection);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save collection'));
  });
  db.close();
}

export async function deleteCollection(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('collections', 'readwrite');
    transaction.objectStore('collections').delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to delete collection'));
  });
  db.close();
}
