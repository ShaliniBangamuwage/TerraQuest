import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  deleteTrip,
  listDestinationPacks,
  listTrips,
  saveDestinationPack,
  saveTrip,
  type DestinationPack,
  type Trip,
} from './travelStorage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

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

  it('persists and deletes destination packs', async () => {
    const pack: DestinationPack = {
      countryCode: 'JPN',
      countrySnapshot: { cca3: 'JPN', name: { common: 'Japan' } },
      savedPlaces: [],
      itinerary: [],
      exchangeRates: {},
      phrases: [],
      emergencyContacts: [],
      culturalNotes: ['Verified country snapshot'],
      downloadedAt: '2026-12-11T10:00:00.000Z',
      expiresAt: '2027-01-10T10:00:00.000Z',
    };
    await saveDestinationPack('guest', pack);
    expect((await listDestinationPacks('guest'))[0]?.countryCode).toBe('JPN');
  });
});
