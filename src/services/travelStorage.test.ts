import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from './api/backendApi';
import {
  deleteExpense,
  deleteDestinationPack,
  deleteTrip,
  enqueueMutation,
  getExchangeRateSnapshot,
  getLastKnownLocation,
  readMutationQueue,
  listDestinationPacks,
  listExpenses,
  listSavedPlaces,
  listTrips,
  saveDestinationPack,
  saveExchangeRateSnapshot,
  saveExpense,
  saveLastKnownLocation,
  savePlace,
  saveTrip,
  syncMutationQueue,
  updateExpense,
  type DestinationPack,
  type Trip,
} from './travelStorage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('./api/backendApi', () => ({
  authenticatedJson: jest.fn(async () => ({ id: 'remote-expense' })),
}));

jest.mock('./repositories/travelRepository', () => {
  const trips: Record<string, unknown[]> = {};
  const expenses: Record<string, unknown[]> = {};
  const places: Record<string, unknown[]> = {};
  const packs: Record<string, unknown[]> = {};
  return {
    readTrips: async (ownerId: string) => trips[ownerId] ?? [],
    writeTrip: async (ownerId: string, trip: unknown) => { trips[ownerId] = [trip, ...(trips[ownerId] ?? []).filter(item => (item as { id?: string }).id !== (trip as { id?: string }).id)]; },
    deleteTripRecord: async (ownerId: string, id: string) => { trips[ownerId] = (trips[ownerId] ?? []).filter(item => (item as { id?: string }).id !== id); },
    readExpenses: async (ownerId: string) => expenses[ownerId] ?? [],
    writeExpense: async (ownerId: string, expense: unknown) => { expenses[ownerId] = [expense, ...(expenses[ownerId] ?? []).filter(item => (item as { id?: string }).id !== (expense as { id?: string }).id)]; },
    deleteExpenseRecord: async (ownerId: string, id: string) => { expenses[ownerId] = (expenses[ownerId] ?? []).filter(item => (item as { id?: string }).id !== id); },
    readPlaces: async (ownerId: string) => places[ownerId] ?? [],
    writePlace: async (ownerId: string, place: unknown) => { places[ownerId] = [place, ...(places[ownerId] ?? [])]; },
    deletePlaceRecord: async (ownerId: string, id: string) => { places[ownerId] = (places[ownerId] ?? []).filter(item => (item as { id?: string }).id !== id); },
    readPacks: async (ownerId: string) => packs[ownerId] ?? [],
    writePack: async (ownerId: string, pack: unknown) => { packs[ownerId] = [pack, ...(packs[ownerId] ?? []).filter(item => (item as { countryCode?: string }).countryCode !== (pack as { countryCode?: string }).countryCode)]; },
    deletePackRecord: async (ownerId: string, code: string) => { packs[ownerId] = (packs[ownerId] ?? []).filter(item => (item as { countryCode?: string }).countryCode !== code); },
  };
});

describe('offline travel persistence', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.mocked(authenticatedJson).mockClear();
  });

  it('creates, edits and persists trips across a restart-style reload', async () => {
    const trip: Trip = {
      id: 'trip-1',
      name: 'Japan field week',
      countryCodes: ['JPN'],
      startDate: '2027-04-01',
      endDate: '2027-04-08',
      travellers: 2,
      budget: 2000,
      currency: 'USD',
      accommodation: '',
      transport: '',
      notes: 'Keep it offline',
      activities: [],
      savedPlaceIds: [],
      updatedAt: '2026-12-11T10:00:00.000Z',
    };
    await saveTrip('guest', trip);
    expect((await listTrips('guest'))[0]?.name).toBe('Japan field week');

    await saveTrip('guest', { ...trip, name: 'Edited Japan week', notes: 'Updated offline' });
    expect((await listTrips('guest'))[0]?.name).toBe('Edited Japan week');

    await deleteTrip('guest', 'trip-1');
    expect(await listTrips('guest')).toEqual([]);
  });

  it('coalesces offline updates and retains an idempotent delete for an uncertain create', async () => {
    await enqueueMutation('account-1', 'trip', 'upsert', { id: 'local-trip', name: 'First' });
    await enqueueMutation('account-1', 'trip', 'upsert', { id: 'local-trip', name: 'Latest' });
    expect(await readMutationQueue('account-1')).toHaveLength(1);
    expect((await readMutationQueue('account-1'))[0]?.payload).toMatchObject({ name: 'Latest' });

    await enqueueMutation('account-1', 'trip', 'delete', { id: 'local-trip' });
    expect(await readMutationQueue('account-1')).toEqual([
      expect.objectContaining({ entity: 'trip', operation: 'delete', payload: { id: 'local-trip' } }),
    ]);

    await enqueueMutation('account-1', 'trip', 'upsert', { id: 'local-trip', name: 'Recreated' });
    expect(await readMutationQueue('account-1')).toEqual([
      expect.objectContaining({ entity: 'trip', operation: 'upsert', payload: { id: 'local-trip', name: 'Recreated' } }),
    ]);
  });

  it('persists and deletes destination packs', async () => {
    const pack: DestinationPack = {
      countryCode: 'JPN',
      countrySnapshot: { cca3: 'JPN', name: { common: 'Japan' } },
      savedPlaces: [{
        id: 'legacy-place',
        provider: 'google',
        placeId: 'ChIJ-offline-reference',
        countryCode: 'JPN',
        name: 'Restricted business name',
        category: 'restaurant',
        address: 'Restricted address',
        latitude: 35.6762,
        longitude: 139.6503,
        savedAt: '2026-12-11T09:00:00.000Z',
      }],
      itinerary: [],
      exchangeRates: {},
      phrases: [],
      emergencyContacts: [],
      culturalNotes: ['Verified country snapshot'],
      downloadedAt: '2026-12-11T10:00:00.000Z',
      expiresAt: '2027-01-10T10:00:00.000Z',
    };
    await saveDestinationPack('guest', pack);
    const stored = (await listDestinationPacks('guest'))[0];
    expect(stored?.countryCode).toBe('JPN');
    expect(stored?.savedPlaces).toEqual([]);
    expect(stored?.savedGooglePlaceIds).toEqual(['ChIJ-offline-reference']);
    expect(await deleteDestinationPack('guest', 'JPN')).toEqual([]);
  });

  it('creates, edits and deletes offline expenses without mixing currencies', async () => {
    const saved = await saveExpense('guest', {
      category: 'food',
      amount: 18.5,
      currency: 'EUR',
      description: 'Lunch',
      spentAt: '2026-12-11T12:00:00.000Z',
    });
    const expense = saved[0];
    expect(expense).toMatchObject({ amount: 18.5, currency: 'EUR', description: 'Lunch' });

    await updateExpense('guest', { ...expense!, amount: 21, description: 'Updated lunch' });
    expect((await listExpenses('guest'))[0]).toMatchObject({ amount: 21, description: 'Updated lunch' });
    await deleteExpense('guest', expense!.id);
    expect(await listExpenses('guest')).toEqual([]);
  });

  it('keeps the last known GPS position offline and scoped to the current account', async () => {
    const location = {
      latitude: 35.6762,
      longitude: 139.6503,
      accuracy: 18,
      timestamp: Date.parse('2026-12-11T09:00:00.000Z'),
      city: 'Tokyo',
      country: 'Japan',
    };
    await saveLastKnownLocation('account-1', location);

    await expect(getLastKnownLocation('account-1')).resolves.toEqual(location);
    await expect(getLastKnownLocation('account-2')).resolves.toBeNull();
  });

  it('persists cached reference exchange rates separately for each account and base currency', async () => {
    const snapshot = {
      base: 'USD',
      date: '2026-12-10',
      fetchedAt: '2026-12-11T09:00:00.000Z',
      rates: { EUR: 0.92 },
    };
    await saveExchangeRateSnapshot('account-1', snapshot);

    await expect(getExchangeRateSnapshot('account-1', 'USD')).resolves.toEqual(snapshot);
    await expect(getExchangeRateSnapshot('account-2', 'USD')).resolves.toBeNull();
    await expect(getExchangeRateSnapshot('account-1', 'EUR')).resolves.toBeNull();
  });

  it('synchronizes linked offline expenses using the trip remote ID', async () => {
    const repository = jest.requireMock('./repositories/travelRepository') as {
      writeTrip: (ownerId: string, trip: unknown) => Promise<void>;
    };
    const remoteTripId = 'c0ffee00-0000-4000-8000-000000000001';
    await repository.writeTrip('account-1', { id: 'local-trip-id', remoteId: remoteTripId });
    await enqueueMutation('account-1', 'expense', 'upsert', {
      id: 'local-expense-id',
      tripId: 'local-trip-id',
      category: 'food',
      amount: 12,
      currency: 'USD',
      description: 'Lunch',
      spentAt: '2026-12-11T12:00:00.000Z',
    });

    await syncMutationQueue('account-1');

    const requestOptions = jest.mocked(authenticatedJson).mock.calls[0]?.[1];
    expect(requestOptions?.method).toBe('POST');
    const body = typeof requestOptions?.body === 'string' ? requestOptions.body : '{}';
    expect(JSON.parse(body)).toMatchObject({ tripId: remoteTripId });
  });

  it('stores Google Place IDs only and sanitizes previously cached provider details', async () => {
    const saved = await savePlace('account-1', {
      provider: 'google',
      placeId: 'ChIJ-example-place',
      name: 'Provider business name',
      category: 'restaurant',
      address: 'Provider street address',
      rating: 4.8,
    });
    const bookmark = saved[0];
    expect(bookmark).toMatchObject({
      provider: 'google',
      placeId: 'ChIJ-example-place',
      name: 'Saved Google place',
      category: 'saved_google_place',
    });
    expect(bookmark).not.toHaveProperty('address');
    expect(bookmark).not.toHaveProperty('rating');
    expect(bookmark).not.toHaveProperty('latitude');
    expect(bookmark).not.toHaveProperty('longitude');
    expect(await readMutationQueue('account-1')).toEqual([]);
    await enqueueMutation('account-1', 'saved-place', 'upsert', {
      id: 'legacy-place-id',
      name: 'Restricted business name',
      category: 'restaurant',
      address: 'Restricted address',
      latitude: 35.6762,
      longitude: 139.6503,
    });
    await syncMutationQueue('account-1');
    expect(await readMutationQueue('account-1')).toEqual([]);
    expect(authenticatedJson).not.toHaveBeenCalled();

    const repository = jest.requireMock('./repositories/travelRepository') as {
      writePlace: (ownerId: string, place: unknown) => Promise<void>;
    };
    await repository.writePlace('account-1', {
      ...bookmark,
      name: 'Legacy provider name',
      category: 'restaurant',
      address: 'Legacy provider address',
      rating: 4.8,
      latitude: 35.6762,
      longitude: 139.6503,
    });
    const sanitized = (await listSavedPlaces('account-1'))[0];
    expect(sanitized).toMatchObject({
      placeId: 'ChIJ-example-place',
      name: 'Saved Google place',
      category: 'saved_google_place',
    });
    expect(sanitized).not.toHaveProperty('address');
    expect(sanitized).not.toHaveProperty('rating');
    expect(sanitized).not.toHaveProperty('latitude');
    expect(sanitized).not.toHaveProperty('longitude');
  });
});
