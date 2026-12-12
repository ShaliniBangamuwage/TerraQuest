import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { RestCountry } from '../../services/api/restCountries';
import {
  readFavouriteTombstones,
  readFavourites,
  removeFavourite,
  writeFavourite,
  writeFavouriteTombstone,
} from '../../services/repositories/countryRepository';
import { applyFavouriteToggle } from './favouritesUtils';
import { authenticatedJson } from '../../services/api/backendApi';
import { trackTravelInterest } from '../../services/api/reels';
import { clearAuthenticatedUser, logout } from '../auth/authSlice';
import { authProviderMode } from '../../services/api/authProviderMode';

type FavouritesState = { items: RestCountry[]; loading: boolean; error: string | null; syncError: string | null };
type FavouritesRootState = { favourites: FavouritesState; auth: { user: { id: string } | null } };
type RemoteFavourite = { countryCode: string; countrySnapshot: RestCountry; createdAt: string };
const initialState: FavouritesState = { items: [], loading: false, error: null, syncError: null };

export const loadFavourites = createAsyncThunk('favourites/load', async (_, { getState }) => {
  const userId = (getState() as FavouritesRootState).auth.user?.id;
  if (!userId) return { items: [] as RestCountry[], syncError: null };
  const [entries, pendingRemovals] = await Promise.all([
    readFavourites(userId),
    readFavouriteTombstones(userId),
  ]);
  const localItems = entries.map(entry => entry.payload as RestCountry);
  if (authProviderMode === 'dummyjson') {
    return { items: localItems, syncError: null };
  }
  try {
    const remote = await authenticatedJson<RemoteFavourite[]>('/users/me/favourites');
    const remoteCodes = new Set(remote.map(item => item.countryCode));
    let syncError: string | null = null;
    for (const code of pendingRemovals) {
      try {
        if (remoteCodes.has(code)) {
          await authenticatedJson(`/users/me/favourites/${encodeURIComponent(code)}`, { method: 'DELETE' });
        }
        await removeFavourite(userId, code);
      } catch {
        syncError = 'Some saved-country removals remain queued for the next sync.';
      }
    }
    const pending = new Set(pendingRemovals);
    const remoteItems = remote
      .filter(item => !pending.has(item.countryCode))
      .map(item => item.countrySnapshot);
    for (const item of remote) {
      if (pending.has(item.countryCode)) continue;
      await writeFavourite(userId, {
        code: item.countryCode,
        payload: item.countrySnapshot,
        updated_at: item.createdAt,
      });
    }
    for (const country of localItems) {
      if (!remoteCodes.has(country.cca3) && !pending.has(country.cca3)) {
        try {
          await authenticatedJson('/users/me/favourites', {
            method: 'POST',
            body: JSON.stringify({ countryCode: country.cca3, countrySnapshot: country }),
          });
        } catch {
          syncError = 'Some saved countries remain queued for the next sync.';
        }
      }
    }
    const merged = new Map<string, RestCountry>();
    [...localItems, ...remoteItems].forEach(country => merged.set(country.cca3, country));
    return { items: [...merged.values()].filter(country => !pending.has(country.cca3)), syncError };
  } catch (error) {
    return {
      items: localItems,
      syncError: error instanceof Error ? error.message : 'Saved countries are available offline; sync failed.',
    };
  }
});

export const toggleFavourite = createAsyncThunk(
  'favourites/toggle',
  async (country: RestCountry, { getState, rejectWithValue }) => {
    try {
      const state = getState() as FavouritesRootState;
      const ownerId = state.auth.user?.id;
      if (!ownerId) return rejectWithValue('Sign in to save destinations');
      const exists = state.favourites.items.some(item => item.cca3 === country.cca3);
      if (exists) await writeFavouriteTombstone(ownerId, country.cca3, new Date().toISOString());
      else await writeFavourite(ownerId, { code: country.cca3, payload: country, updated_at: new Date().toISOString() });
      let syncError: string | null = null;
      if (authProviderMode === 'backend') {
        try {
          if (exists) {
            await authenticatedJson(`/users/me/favourites/${encodeURIComponent(country.cca3)}`, { method: 'DELETE' });
            await removeFavourite(ownerId, country.cca3);
          } else {
            await authenticatedJson('/users/me/favourites', {
              method: 'POST',
              body: JSON.stringify({ countryCode: country.cca3, countrySnapshot: country }),
            });
          }
        } catch (error) {
          syncError = error instanceof Error ? error.message : 'Saved locally; server sync failed.';
        }
      }
      if (!exists && authProviderMode === 'backend') {
        const name = country.name.common;
        try {
          await trackTravelInterest(ownerId, 'FAVOURITE_COUNTRY', {
            countryCode: country.cca3,
            ...(name ? { countryName: name } : {}),
            ...(country.region ? { region: country.region } : {}),
          });
        } catch (error) {
          syncError = error instanceof Error ? error.message : 'Saved destination; preference sync failed.';
        }
      }
      return { country, favourite: !exists, syncError };
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : 'Unable to update favourites');
    }
  },
);

const favouritesSlice = createSlice({
  name: 'favourites',
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(loadFavourites.pending, state => { state.loading = true; })
      .addCase(loadFavourites.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload.items;
        state.syncError = action.payload.syncError;
      })
      .addCase(loadFavourites.rejected, (state, action) => { state.loading = false; state.error = String(action.error.message ?? 'Unable to load favourites'); })
      .addCase(toggleFavourite.fulfilled, (state, action) => {
        state.items = applyFavouriteToggle(
          state.items,
          action.payload.country,
          action.payload.favourite,
        );
        state.syncError = action.payload.syncError;
      })
      .addCase(toggleFavourite.rejected, (state, action) => { state.error = String(action.payload ?? 'Unable to update favourites'); })
      .addCase(logout.fulfilled, () => initialState)
      .addCase(logout.rejected, () => initialState)
      .addCase(clearAuthenticatedUser, () => initialState);
  },
});

export const favouritesReducer = favouritesSlice.reducer;
