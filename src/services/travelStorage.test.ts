import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedJson } from './api/backendApi';
import {
  deleteExpense,
  deleteEmergencyContact,
  deleteJournalEntry,
  deleteDestinationPack,
  deleteTrip,
  enqueueMutation,
  getNearbyPlacesSnapshot,
  getExchangeRateSnapshot,
  getLastKnownLocation,
  readMutationQueue,
  listDestinationPacks,
  listExpenses,
  listEmergencyContacts,
  listJournalEntries,
  listSavedPlaces,
  listTrips,
  saveDestinationPack,
  saveExchangeRateSnapshot,
  saveExpense,
  saveEmergencyContact,
  saveJournalEntry,
  saveLastKnownLocation,
  saveNearbyPlacesSnapshot,
  savePlace,
  saveTrip,
  syncAccountTravelRecords,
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
    jest.mocked(authenticatedJson).mockReset();
    jest.mocked(authenticatedJson).mockImplementation(async <T>() => ({ id: 'remote-expense' } as T));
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
        provider: 'osm',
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
    expect(stored?.savedOsmPlaceIds).toEqual(['ChIJ-offline-reference']);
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

  it('caches nearby provider results locally per account and nearby area', async () => {
    const snapshot = {
      category: 'restaurant',
      latitude: 35.6762,
      longitude: 139.6503,
      fetchedAt: '2026-12-11T09:00:00.000Z',
      places: [{
        id: 'osm-N123',
        name: 'Tokyo Restaurant',
        category: 'restaurant',
        latitude: 35.6765,
        longitude: 139.6508,
        mapsUrl: 'https://www.openstreetmap.org/?mlat=35.6765&mlon=139.6508',
      }],
    };
    await saveNearbyPlacesSnapshot('account-1', snapshot);

    await expect(getNearbyPlacesSnapshot('account-1', 'restaurant', 35.6762, 139.6503))
      .resolves.toEqual(snapshot);
    await expect(getNearbyPlacesSnapshot('account-2', 'restaurant', 35.6762, 139.6503))
      .resolves.toBeNull();
    await expect(getNearbyPlacesSnapshot('account-1', 'restaurant', 35.7, 139.65))
      .resolves.toBeNull();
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

  it('keeps new emergency contacts and journal entries locally available when sync is offline', async () => {
    jest.mocked(authenticatedJson).mockRejectedValue(new Error('Network unavailable'));

    await saveEmergencyContact('account-offline', {
      id: 'local-contact-1',
      label: 'Home',
      phone: '+1 555 0100',
    });
    await saveJournalEntry('account-offline', {
      id: 'local-entry-1',
      title: 'Field note',
      body: 'Saved without a connection.',
      visitedAt: '2026-12-11T12:00:00.000Z',
    });

    expect(await listEmergencyContacts('account-offline')).toMatchObject([
      { id: 'local-contact-1', label: 'Home', phone: '+1 555 0100' },
    ]);
    expect(await listJournalEntries('account-offline')).toMatchObject([
      { id: 'local-entry-1', body: 'Saved without a connection.' },
    ]);
    expect(await listEmergencyContacts('another-account')).toEqual([]);
    expect(await listJournalEntries('another-account')).toEqual([]);
    expect(await readMutationQueue('account-offline')).toEqual(expect.arrayContaining([
      expect.objectContaining({ entity: 'emergency-contact', operation: 'upsert', attempts: 1 }),
      expect.objectContaining({ entity: 'journal-entry', operation: 'upsert', attempts: 1 }),
    ]));

    jest.mocked(authenticatedJson).mockImplementation(async <T>() => ({ id: 'remote-after-reconnect' } as T));
    await syncMutationQueue('account-offline', true);
    expect(await readMutationQueue('account-offline')).toEqual([]);
    expect((await listEmergencyContacts('account-offline'))[0]?.remoteId).toBe('remote-after-reconnect');
    expect((await listJournalEntries('account-offline'))[0]?.remoteId).toBe('remote-after-reconnect');
  });

  it('reconciles server IDs for contact and journal create, update and delete mutations', async () => {
    await saveEmergencyContact('account-1', {
      id: 'local-contact-2',
      label: 'Home',
      phone: '+1 555 0100',
    });
    let contacts = await listEmergencyContacts('account-1');
    expect(contacts[0]?.remoteId).toBe('remote-expense');

    await saveEmergencyContact('account-1', {
      id: 'local-contact-2',
      label: 'Updated home',
      phone: '+1 555 0101',
    });
    await saveJournalEntry('account-1', {
      id: 'local-entry-2',
      title: 'First note',
      body: 'First body',
      visitedAt: '2026-12-11T12:00:00.000Z',
    });
    await saveJournalEntry('account-1', {
      id: 'local-entry-2',
      title: 'Updated note',
      body: 'Updated body',
      visitedAt: '2026-12-11T13:00:00.000Z',
    });

    expect(jest.mocked(authenticatedJson).mock.calls.map(([path, options]) => [path, options?.method])).toEqual([
      ['/travel/emergency-contacts', 'POST'],
      ['/travel/emergency-contacts/remote-expense', 'PATCH'],
      ['/travel/journal-entries', 'POST'],
      ['/travel/journal-entries/remote-expense', 'PATCH'],
    ]);
    expect((await listJournalEntries('account-1'))[0]?.remoteId).toBe('remote-expense');

    await deleteEmergencyContact('account-1', 'local-contact-2');
    await deleteJournalEntry('account-1', 'local-entry-2');
    expect(jest.mocked(authenticatedJson).mock.calls.slice(-2).map(([path, options]) => [path, options?.method])).toEqual([
      ['/travel/emergency-contacts/remote-expense', 'DELETE'],
      ['/travel/journal-entries/remote-expense', 'DELETE'],
    ]);
    expect(await listEmergencyContacts('account-1')).toEqual([]);
    expect(await listJournalEntries('account-1')).toEqual([]);
    expect(await readMutationQueue('account-1')).toEqual([]);
  });

  it('hydrates remote account records without persisting journal coordinates', async () => {
    jest.mocked(authenticatedJson).mockImplementation(async <T>(path: string) => {
      if (path === '/travel/emergency-contacts') {
        return [{
          id: 'remote-contact-3',
          clientMutationId: 'local-contact-3',
          label: 'Trusted person',
          phone: '+1 555 0102',
        }] as T;
      }
      if (path === '/travel/journal-entries') {
        return [{
          id: 'remote-entry-3',
          clientMutationId: 'local-entry-3',
          title: 'Remote note',
          body: 'Synced from another device.',
          visitedAt: '2026-12-11T14:00:00.000Z',
          latitude: 35.6,
          longitude: 139.6,
        }] as T;
      }
      return { id: 'remote-id' } as T;
    });

    await syncAccountTravelRecords('account-1', true);

    expect(await listEmergencyContacts('account-1')).toEqual([{
      id: 'local-contact-3',
      remoteId: 'remote-contact-3',
      label: 'Trusted person',
      phone: '+1 555 0102',
    }]);
    expect(await listJournalEntries('account-1')).toEqual([{
      id: 'local-entry-3',
      remoteId: 'remote-entry-3',
      title: 'Remote note',
      body: 'Synced from another device.',
      visitedAt: '2026-12-11T14:00:00.000Z',
    }]);
  });

  it('stores OpenStreetMap place references only and sanitizes previously cached provider details', async () => {
    const saved = await savePlace('account-1', {
      provider: 'osm',
      placeId: 'osm-example-place',
      name: 'Provider business name',
      category: 'restaurant',
      address: 'Provider street address',
      rating: 4.8,
    });
    const bookmark = saved[0];
    expect(bookmark).toMatchObject({
      provider: 'osm',
      placeId: 'osm-example-place',
      name: 'Saved OpenStreetMap place',
      category: 'saved_osm_place',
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
      placeId: 'osm-example-place',
      name: 'Saved OpenStreetMap place',
      category: 'saved_osm_place',
    });
    expect(sanitized).not.toHaveProperty('address');
    expect(sanitized).not.toHaveProperty('rating');
    expect(sanitized).not.toHaveProperty('latitude');
    expect(sanitized).not.toHaveProperty('longitude');
  });
});
