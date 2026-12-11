import * as SQLite from 'expo-sqlite';
import type { DestinationPack, Expense, SavedPlace, Trip } from '../travelStorage';

const dbName = 'terraquest.db';

export async function readTrips(ownerId: string): Promise<Trip[]> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    const rows = await db.getAllAsync<{ payload: string }>('SELECT payload FROM travel_trips WHERE owner_id = ? ORDER BY updated_at DESC', ownerId);
    return rows.map(row => JSON.parse(row.payload) as Trip);
  } finally {
    await db.closeAsync();
  }
}

export async function writeTrip(ownerId: string, trip: Trip): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    await db.runAsync(
      'INSERT OR REPLACE INTO travel_trips (owner_id, id, payload, updated_at) VALUES (?, ?, ?, ?)',
      ownerId, trip.id, JSON.stringify(trip), trip.updatedAt,
    );
  } finally {
    await db.closeAsync();
  }
}

export async function deleteTripRecord(ownerId: string, tripId: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try { await db.runAsync('DELETE FROM travel_trips WHERE owner_id = ? AND id = ?', ownerId, tripId); }
  finally { await db.closeAsync(); }
}

export async function readExpenses(ownerId: string): Promise<Expense[]> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    const rows = await db.getAllAsync<{ payload: string }>('SELECT payload FROM travel_expenses WHERE owner_id = ? ORDER BY updated_at DESC', ownerId);
    return rows.map(row => JSON.parse(row.payload) as Expense);
  } finally { await db.closeAsync(); }
}

export async function writeExpense(ownerId: string, expense: Expense): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    await db.runAsync(
      'INSERT OR REPLACE INTO travel_expenses (owner_id, id, payload, updated_at) VALUES (?, ?, ?, ?)',
      ownerId, expense.id, JSON.stringify(expense), expense.spentAt,
    );
  } finally { await db.closeAsync(); }
}

export async function deleteExpenseRecord(ownerId: string, expenseId: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try { await db.runAsync('DELETE FROM travel_expenses WHERE owner_id = ? AND id = ?', ownerId, expenseId); }
  finally { await db.closeAsync(); }
}

export async function readPlaces(ownerId: string): Promise<SavedPlace[]> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    const rows = await db.getAllAsync<{ payload: string }>('SELECT payload FROM travel_places WHERE owner_id = ? ORDER BY updated_at DESC', ownerId);
    return rows.map(row => JSON.parse(row.payload) as SavedPlace);
  } finally { await db.closeAsync(); }
}

export async function writePlace(ownerId: string, place: SavedPlace): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    await db.runAsync(
      'INSERT OR REPLACE INTO travel_places (owner_id, id, payload, updated_at) VALUES (?, ?, ?, ?)',
      ownerId, place.id, JSON.stringify(place), place.savedAt,
    );
  } finally { await db.closeAsync(); }
}

export async function deletePlaceRecord(ownerId: string, placeId: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try { await db.runAsync('DELETE FROM travel_places WHERE owner_id = ? AND id = ?', ownerId, placeId); }
  finally { await db.closeAsync(); }
}

export async function readPacks(ownerId: string): Promise<DestinationPack[]> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    const rows = await db.getAllAsync<{ payload: string }>('SELECT payload FROM destination_packs WHERE owner_id = ? ORDER BY downloaded_at DESC', ownerId);
    return rows.map(row => JSON.parse(row.payload) as DestinationPack);
  } finally { await db.closeAsync(); }
}

export async function writePack(ownerId: string, pack: DestinationPack): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    await db.runAsync(
      'INSERT OR REPLACE INTO destination_packs (owner_id, country_code, payload, downloaded_at, expires_at) VALUES (?, ?, ?, ?, ?)',
      ownerId, pack.countryCode, JSON.stringify(pack), pack.downloadedAt, pack.expiresAt,
    );
  } finally { await db.closeAsync(); }
}

export async function deletePackRecord(ownerId: string, countryCode: string): Promise<void> {
  const db = await SQLite.openDatabaseAsync(dbName);
  try { await db.runAsync('DELETE FROM destination_packs WHERE owner_id = ? AND country_code = ?', ownerId, countryCode); }
  finally { await db.closeAsync(); }
}
