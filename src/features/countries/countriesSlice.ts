import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { fetchCountries, fetchCountryByCode, type RestCountry } from '../../services/api/restCountries';
import { readCachedCountries, writeCachedCountries } from '../../services/repositories/countryRepository';
import { preserveCachedData } from './offlineUtils';

type CountriesState = {
  items: RestCountry[];
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
  lastSyncedAt: string | null;
  refreshing: boolean;
};

const initialState: CountriesState = {
  items: [],
  status: 'idle',
  error: null,
  lastSyncedAt: null,
  refreshing: false,
};

export const loadCachedCountries = createAsyncThunk('countries/loadCache', async () => {
  const cached = await readCachedCountries();
  return {
    countries: cached.map(entry => entry.payload as RestCountry),
    lastSyncedAt: cached.reduce<string | null>(
      (latest, entry) => !latest || entry.updated_at > latest ? entry.updated_at : latest,
      null,
    ),
  };
});

export const refreshCountries = createAsyncThunk(
  'countries/refresh',
  async (_, { rejectWithValue }) => {
    try {
      const countries = await fetchCountries();
      if (countries.length === 0) throw new Error('Country service returned an empty catalogue.');
      const now = new Date().toISOString();
      await writeCachedCountries(
        countries.map(country => ({ code: country.cca3, payload: country, updated_at: now })),
      );
      return { countries, now };
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : 'Unable to refresh countries');
    }
  },
);

export const loadCountry = createAsyncThunk(
  'countries/loadCountry',
  async (code: string, { rejectWithValue }) => {
    try {
      const countries = await fetchCountryByCode(code);
      return countries[0] ?? null;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : 'Unable to load country');
    }
  },
);

const countriesSlice = createSlice({
  name: 'countries',
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(loadCachedCountries.fulfilled, (state, action) => {
        if (state.items.length > 0) return;
        state.items = action.payload.countries;
        state.lastSyncedAt = action.payload.lastSyncedAt;
        if (action.payload.countries.length > 0) state.status = 'succeeded';
      })
      .addCase(refreshCountries.pending, state => {
        state.refreshing = true;
        state.error = null;
        if (state.items.length === 0) state.status = 'loading';
      })
      .addCase(refreshCountries.fulfilled, (state, action) => {
        state.items = action.payload.countries;
        state.status = 'succeeded';
        state.refreshing = false;
        state.lastSyncedAt = action.payload.now;
      })
      .addCase(refreshCountries.rejected, (state, action) => {
        state.items = preserveCachedData(state.items, true);
        state.status = state.items.length > 0 ? 'succeeded' : 'failed';
        state.error = String(action.payload ?? 'Unable to refresh countries');
        state.refreshing = false;
      });
  },
});

export const countriesReducer = countriesSlice.reducer;
