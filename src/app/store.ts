import { configureStore } from '@reduxjs/toolkit';
import { preferencesReducer } from './preferencesSlice';
import { authReducer } from '../features/auth/authSlice';
import { countriesReducer } from '../features/countries/countriesSlice';
import { favouritesReducer } from '../features/favourites/favouritesSlice';
import { collectionsReducer } from '../features/collections/collectionsSlice';

export const makeStore = () =>
  configureStore({
    reducer: {
      preferences: preferencesReducer,
      auth: authReducer,
      countries: countriesReducer,
      favourites: favouritesReducer,
      collections: collectionsReducer,
    },
  });

export const store = makeStore();

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
