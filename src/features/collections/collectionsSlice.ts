import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { RestCountry } from '../../services/api/restCountries';
import { authenticatedJson } from '../../services/api/backendApi';
import {
  deleteCollection,
  readCollections,
  saveCollection,
  type CountryCollection,
} from '../../services/repositories/countryRepository';
import { clearAuthenticatedUser, logout } from '../auth/authSlice';

type CollectionsState = {
  items: CountryCollection[];
  loading: boolean;
  error: string | null;
  syncError: string | null;
};
type CollectionsRootState = {
  collections: CollectionsState;
  countries: { items: RestCountry[] };
  auth: { user: { id: string } | null };
};
type RemoteCollection = {
  id: string;
  name: string;
  items: { countryCode: string; countrySnapshot?: RestCountry }[];
};

const initialState: CollectionsState = { items: [], loading: false, error: null, syncError: null };

async function syncLocalCollection(
  collection: CountryCollection,
  countries: RestCountry[],
): Promise<{ collection: CountryCollection; error: string | null }> {
  let current = collection;
  let syncError: string | null = null;
  try {
    if (!current.remoteId) {
      const created = await authenticatedJson<{ id: string }>('/users/me/collections', {
        method: 'POST',
        body: JSON.stringify({ name: current.name }),
      });
      current = { ...current, remoteId: created.id, pendingName: undefined };
      await saveCollection(current);
    }

    const pending = new Set(current.pendingRemovedCodes ?? []);
    const syncedRemovals = new Set<string>();
    for (const code of pending) {
      try {
        await authenticatedJson(`/users/me/collections/${current.remoteId}/items/${encodeURIComponent(code)}`, {
          method: 'DELETE',
        });
        syncedRemovals.add(code);
      } catch {
        syncError = 'Some collection removals remain queued for the next sync.';
      }
    }
    const countryByCode = new Map(countries.map(country => [country.cca3, country]));
    for (const code of current.countryCodes) {
      if (pending.has(code)) continue;
      const country = countryByCode.get(code);
      if (!country) continue;
      await authenticatedJson(`/users/me/collections/${current.remoteId}/items`, {
        method: 'POST',
        body: JSON.stringify({ countryCode: code, countrySnapshot: country }),
      });
    }
    current = {
      ...current,
      countryCodes: current.countryCodes.filter(code => !syncedRemovals.has(code)),
      pendingRemovedCodes: (current.pendingRemovedCodes ?? []).filter(code => !syncedRemovals.has(code)),
      updatedAt: new Date().toISOString(),
    };
    await saveCollection(current);
    return { collection: current, error: syncError };
  } catch (error) {
    return {
      collection: current,
      error: error instanceof Error ? error.message : 'Collection saved locally; server sync failed.',
    };
  }
}

export const loadCollections = createAsyncThunk(
  'collections/load',
  async (_, { getState }) => {
    const root = getState() as CollectionsRootState;
    const ownerId = root.auth.user?.id;
    if (!ownerId) return { items: [] as CountryCollection[], syncError: null };
    const local = await readCollections(ownerId);
    try {
      const remote = await authenticatedJson<RemoteCollection[]>('/users/me/collections');
      const merged: CountryCollection[] = [];
      let syncError: string | null = null;
      for (const remoteCollection of remote) {
        let current = local.find(item => item.remoteId === remoteCollection.id) ?? {
          id: `${ownerId}:remote:${remoteCollection.id}`,
          remoteId: remoteCollection.id,
          name: remoteCollection.name,
          countryCodes: [],
          pendingRemovedCodes: [],
          updatedAt: new Date().toISOString(),
        };
        let resolvedName = remoteCollection.name;
        if (current.pendingName) {
          try {
            resolvedName = current.pendingName;
            await authenticatedJson(`/users/me/collections/${remoteCollection.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ name: current.pendingName }),
            });
            current = { ...current, name: resolvedName, pendingName: undefined };
          } catch {
            resolvedName = current.name;
            syncError = 'Some collection renames remain queued for the next sync.';
          }
        }
        const remoteCodes = new Set(remoteCollection.items.map(item => item.countryCode));
        const pending = new Set(current.pendingRemovedCodes ?? []);
        for (const code of pending) {
          if (!remoteCodes.has(code)) pending.delete(code);
        }
        const countryByCode = new Map(root.countries.items.map(country => [country.cca3, country]));
        for (const code of remoteCodes) {
          if (!pending.has(code)) continue;
          try {
            await authenticatedJson(`/users/me/collections/${remoteCollection.id}/items/${encodeURIComponent(code)}`, {
              method: 'DELETE',
            });
            remoteCodes.delete(code);
            pending.delete(code);
          } catch {
            syncError = 'Some collection removals remain queued for the next sync.';
          }
        }
        for (const code of current.countryCodes) {
          if (remoteCodes.has(code) || pending.has(code)) continue;
          const country = countryByCode.get(code);
          if (!country) continue;
          try {
            await authenticatedJson(`/users/me/collections/${remoteCollection.id}/items`, {
              method: 'POST',
              body: JSON.stringify({ countryCode: code, countrySnapshot: country }),
            });
            remoteCodes.add(code);
          } catch {
            syncError = 'Some collection changes remain queued for the next sync.';
          }
        }
        const updated: CountryCollection = {
          ...current,
          name: current.pendingName ? current.name : resolvedName,
          remoteId: remoteCollection.id,
          countryCodes: [...new Set([...remoteCodes, ...current.countryCodes])].filter(code => !pending.has(code)),
          pendingRemovedCodes: [...pending],
          updatedAt: new Date().toISOString(),
        };
        await saveCollection(updated);
        merged.push(updated);
      }
      const remoteIds = new Set(remote.map(item => item.id));
      for (const collection of local.filter(item => item.remoteId && !remoteIds.has(item.remoteId))) {
        merged.push(collection);
        syncError = 'Some cached collections are not present on the server; local data was retained.';
      }
      for (const collection of local.filter(item => !item.remoteId)) {
        const synced = await syncLocalCollection(collection, root.countries.items);
        merged.push(synced.collection);
        if (synced.error) syncError = synced.error;
      }
      return { items: merged, syncError };
    } catch (error) {
      return {
        items: local,
        syncError: error instanceof Error ? error.message : 'Collections are available offline; sync failed.',
      };
    }
  },
);

export const createCollection = createAsyncThunk(
  'collections/create',
  async (name: string, { getState, rejectWithValue }) => {
    const cleanName = name.trim();
    const root = getState() as CollectionsRootState;
    const ownerId = root.auth.user?.id;
    if (!ownerId) return rejectWithValue('Sign in to create a collection');
    if (!cleanName) return rejectWithValue('Give your collection a name');
    if (root.collections.items.some(item => item.name.toLowerCase() === cleanName.toLowerCase())) {
      return rejectWithValue('A collection with that name already exists');
    }
    let collection: CountryCollection = {
      id: `${ownerId}:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: cleanName,
      countryCodes: [],
      pendingRemovedCodes: [],
      updatedAt: new Date().toISOString(),
    };
    await saveCollection(collection);
    const synced = await syncLocalCollection(collection, root.countries.items);
    if (synced.error && /already exists/i.test(synced.error)) {
      await deleteCollection(collection.id);
      return rejectWithValue(synced.error);
    }
    collection = synced.collection;
    return { collection, syncError: synced.error };
  },
);

export const renameCollection = createAsyncThunk(
  'collections/rename',
  async (
    { id, name }: { id: string; name: string },
    { getState, rejectWithValue },
  ) => {
    const cleanName = name.trim();
    const root = getState() as CollectionsRootState;
    const ownerId = root.auth.user?.id;
    const collection = root.collections.items.find(item => item.id === id);
    if (!ownerId || !collection || !id.startsWith(`${ownerId}:`)) {
      return rejectWithValue('Collection is no longer available');
    }
    if (!cleanName) return rejectWithValue('Give your collection a name');
    if (root.collections.items.some(item => item.id !== id && item.name.toLowerCase() === cleanName.toLowerCase())) {
      return rejectWithValue('A collection with that name already exists');
    }

    let updated: CountryCollection = {
      ...collection,
      name: cleanName,
      pendingName: collection.remoteId ? cleanName : undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveCollection(updated);
    if (!collection.remoteId) return { collection: updated, syncError: null };
    try {
      await authenticatedJson(`/users/me/collections/${collection.remoteId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: cleanName }),
      });
      updated = { ...updated, pendingName: undefined };
      await saveCollection(updated);
      return { collection: updated, syncError: null };
    } catch (error) {
      return {
        collection: updated,
        syncError: error instanceof Error ? error.message : 'Collection renamed locally; server sync failed.',
      };
    }
  },
);

export const toggleCollectionCountry = createAsyncThunk(
  'collections/toggleCountry',
  async (
    { collectionId, countryCode }: { collectionId: string; countryCode: string },
    { getState, rejectWithValue },
  ) => {
    const root = getState() as CollectionsRootState;
    const ownerId = root.auth.user?.id;
    const collection = root.collections.items.find(item => item.id === collectionId);
    if (!ownerId) return rejectWithValue('Sign in to update this collection');
    if (!collection) return rejectWithValue('Collection is no longer available');
    const hasCountry = collection.countryCodes.includes(countryCode);
    const pending = new Set(collection.pendingRemovedCodes ?? []);
    if (hasCountry) pending.add(countryCode);
    else pending.delete(countryCode);
    let updated: CountryCollection = {
      ...collection,
      countryCodes: hasCountry
        ? collection.countryCodes.filter(code => code !== countryCode)
        : [...collection.countryCodes, countryCode],
      pendingRemovedCodes: [...pending],
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveCollection(updated);
      if (collection.remoteId) {
        if (hasCountry) {
          await authenticatedJson(`/users/me/collections/${collection.remoteId}/items/${encodeURIComponent(countryCode)}`, {
            method: 'DELETE',
          });
          updated.pendingRemovedCodes = (updated.pendingRemovedCodes ?? []).filter(code => code !== countryCode);
        } else {
          const country = root.countries.items.find(item => item.cca3 === countryCode);
          if (country) {
            await authenticatedJson(`/users/me/collections/${collection.remoteId}/items`, {
              method: 'POST',
              body: JSON.stringify({ countryCode, countrySnapshot: country }),
            });
          }
        }
        await saveCollection(updated);
      }
      return { collection: updated, syncError: null };
    } catch (error) {
      return {
        collection: updated,
        syncError: error instanceof Error ? error.message : 'Collection updated locally; server sync failed.',
      };
    }
  },
);

export const removeCollection = createAsyncThunk(
  'collections/remove',
  async (id: string, { getState, rejectWithValue }) => {
    const root = getState() as CollectionsRootState;
    const ownerId = root.auth.user?.id;
    const collection = root.collections.items.find(item => item.id === id);
    if (!ownerId || !collection || !id.startsWith(`${ownerId}:`)) {
      return rejectWithValue('Collection is no longer available');
    }
    if (collection.remoteId) {
      try {
        await authenticatedJson(`/users/me/collections/${collection.remoteId}`, { method: 'DELETE' });
      } catch (error) {
        if (error instanceof Error && /collection.*(?:unavailable|not found)/i.test(error.message)) {
          await deleteCollection(id);
          return id;
        }
        return rejectWithValue(error instanceof Error ? error.message : 'Unable to delete collection while offline');
      }
    }
    await deleteCollection(id);
    return id;
  },
);

const collectionsSlice = createSlice({
  name: 'collections',
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(loadCollections.pending, state => { state.loading = true; state.error = null; })
      .addCase(loadCollections.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload.items;
        state.syncError = action.payload.syncError;
      })
      .addCase(loadCollections.rejected, (state, action) => { state.loading = false; state.error = action.error.message ?? 'Unable to load collections'; })
      .addCase(createCollection.fulfilled, (state, action) => {
        state.items.push(action.payload.collection);
        state.syncError = action.payload.syncError;
        state.error = null;
      })
      .addCase(createCollection.rejected, (state, action) => { state.error = String(action.payload ?? action.error.message ?? 'Unable to create collection'); })
      .addCase(renameCollection.fulfilled, (state, action) => {
        state.items = state.items.map(item => item.id === action.payload.collection.id ? action.payload.collection : item);
        state.syncError = action.payload.syncError;
        state.error = null;
      })
      .addCase(renameCollection.rejected, (state, action) => { state.error = String(action.payload ?? 'Unable to rename collection'); })
      .addCase(toggleCollectionCountry.fulfilled, (state, action) => {
        state.items = state.items.map(item => item.id === action.payload.collection.id ? action.payload.collection : item);
        state.syncError = action.payload.syncError;
        state.error = null;
      })
      .addCase(toggleCollectionCountry.rejected, (state, action) => { state.error = String(action.payload ?? 'Unable to update collection'); })
      .addCase(removeCollection.fulfilled, (state, action) => { state.items = state.items.filter(item => item.id !== action.payload); })
      .addCase(removeCollection.rejected, (state, action) => { state.error = String(action.payload ?? 'Unable to delete collection'); })
      .addCase(logout.fulfilled, () => initialState)
      .addCase(logout.rejected, () => initialState)
      .addCase(clearAuthenticatedUser, () => initialState);
  },
});

export const collectionsReducer = collectionsSlice.reducer;
