import * as SQLite from 'expo-sqlite';
import type { CountryCollection } from './countryRepository.web';

export type CachedCountry = {
  code: string;
  payload: unknown;
  updated_at: string;
};

export async function readCachedCountries(): Promise<CachedCountry[]> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  const rows = await db.getAllAsync<{ code: string; payload: string; updated_at: string }>(
    'SELECT code, payload, updated_at FROM countries',
  );
  await db.closeAsync();
  return rows.map(row => ({ code: row.code, payload: JSON.parse(row.payload), updated_at: row.updated_at }));
}

export async function writeCachedCountries(countries: CachedCountry[]): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM countries');
    for (const country of countries) {
      await db.runAsync(
        'INSERT INTO countries (code, name, payload, updated_at) VALUES (?, ?, ?, ?)',
        country.code,
        typeof country.payload === 'object' && country.payload !== null && 'name' in country.payload
          ? String((country.payload as { name: { common: string } }).name.common)
          : country.code,
        JSON.stringify(country.payload),
        country.updated_at,
      );
    }
  });
  await db.closeAsync();
}

export async function clearCachedCountries(): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  try {
    await db.runAsync('DELETE FROM countries');
  } finally {
    await db.closeAsync();
  }
}

function scopedKey(ownerId: string, value: string): string {
  return `${ownerId}:${value}`;
}

export async function readFavourites(ownerId: string): Promise<CachedCountry[]> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  const rows = await db.getAllAsync<{ country_code: string; country_snapshot: string; created_at: string }>(
    'SELECT country_code, country_snapshot, created_at FROM favourites WHERE substr(country_code, 1, ?) = ?',
    ownerId.length + 1,
    `${ownerId}:`,
  );
  await db.closeAsync();
  return rows
    .map(row => ({
      code: row.country_code.slice(ownerId.length + 1),
      payload: JSON.parse(row.country_snapshot) as unknown,
      updated_at: row.created_at,
    }))
    .filter(row => !isFavouriteTombstone(row.payload));
}

function isFavouriteTombstone(value: unknown): boolean {
  return typeof value === 'object' && value !== null && '__deleted' in value && value.__deleted === true;
}

export async function readFavouriteTombstones(ownerId: string): Promise<string[]> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  const rows = await db.getAllAsync<{ country_code: string; country_snapshot: string }>(
    'SELECT country_code, country_snapshot FROM favourites WHERE substr(country_code, 1, ?) = ?',
    ownerId.length + 1,
    `${ownerId}:`,
  );
  await db.closeAsync();
  return rows
    .filter(row => isFavouriteTombstone(JSON.parse(row.country_snapshot) as unknown))
    .map(row => row.country_code.slice(ownerId.length + 1));
}

export async function writeFavourite(ownerId: string, country: CachedCountry): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  await db.runAsync(
    'INSERT OR REPLACE INTO favourites (country_code, country_snapshot, created_at) VALUES (?, ?, ?)',
    scopedKey(ownerId, country.code),
    JSON.stringify(country.payload),
    country.updated_at,
  );
  await db.closeAsync();
}

export async function removeFavourite(ownerId: string, code: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  await db.runAsync('DELETE FROM favourites WHERE country_code = ?', scopedKey(ownerId, code));
  await db.closeAsync();
}

export async function writeFavouriteTombstone(ownerId: string, code: string, updatedAt: string): Promise<void> {
  await writeFavourite(ownerId, {
    code,
    payload: { __deleted: true },
    updated_at: updatedAt,
  });
}

export async function readCollections(ownerId: string): Promise<CountryCollection[]> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  const rows = await db.getAllAsync<{ id: string; remote_id: string | null; name: string; country_codes: string; updated_at: string }>(
    'SELECT id, remote_id, name, country_codes, updated_at FROM collections WHERE substr(id, 1, ?) = ? ORDER BY name',
    ownerId.length + 1,
    `${ownerId}:`,
  );
  await db.closeAsync();
  return rows.map(row => {
    const stored: unknown = JSON.parse(row.country_codes);
    const state = Array.isArray(stored)
      ? { countryCodes: stored as string[], pendingRemovedCodes: [] as string[], pendingName: undefined }
      : stored as { countryCodes: string[]; pendingRemovedCodes?: string[]; pendingName?: string };
    return {
      id: row.id,
      ...(row.remote_id ? { remoteId: row.remote_id } : {}),
      name: row.name,
      countryCodes: state.countryCodes,
      pendingRemovedCodes: state.pendingRemovedCodes ?? [],
      pendingName: state.pendingName,
      updatedAt: row.updated_at,
    };
  });
}

export async function saveCollection(collection: CountryCollection): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  await db.runAsync(
    'INSERT OR REPLACE INTO collections (id, remote_id, name, country_codes, updated_at) VALUES (?, ?, ?, ?, ?)',
    collection.id,
    collection.remoteId ?? null,
    collection.name,
    JSON.stringify({
      countryCodes: collection.countryCodes,
      pendingRemovedCodes: collection.pendingRemovedCodes ?? [],
      pendingName: collection.pendingName,
    }),
    collection.updatedAt,
  );
  await db.closeAsync();
}

export async function deleteCollection(id: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync('terraquest.db');
  await db.runAsync('DELETE FROM collections WHERE id = ?', id);
  await db.closeAsync();
}
