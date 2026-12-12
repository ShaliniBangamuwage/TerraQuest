import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ApiUser } from '../../services/api/backendApi';
import { loginWithGoogleBackend } from '../../services/api/backendApi';
import { authProvider } from '../../services/api/authProvider';

type AuthUser = ApiUser;
type AuthState = { user: AuthUser | null; loading: boolean; restoring: boolean; error: string | null };

const initialState: AuthState = { user: null, loading: false, restoring: true, error: null };

export const restoreSession = createAsyncThunk('auth/restoreSession', async () => authProvider.restoreSession());

export const login = createAsyncThunk(
  'auth/login',
  async ({ email, password }: { email: string; password: string }) => authProvider.login(email, password),
);

export const loginWithGoogle = createAsyncThunk(
  'auth/loginWithGoogle',
  async ({ idToken }: { idToken: string }) => loginWithGoogleBackend(idToken),
);

export const register = createAsyncThunk(
  'auth/register',
  async (input: { fullName: string; email: string; password: string; confirmPassword: string }) =>
    authProvider.register(input),
);

export const logout = createAsyncThunk('auth/logout', async () => authProvider.logout());

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    updateAuthenticatedUser(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload;
    },
    clearAuthenticatedUser(state) {
      state.user = null;
      state.restoring = false;
      state.error = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(restoreSession.pending, state => { state.restoring = true; state.error = null; })
      .addCase(restoreSession.fulfilled, (state, action) => {
        state.restoring = false;
        state.user = action.payload;
        state.error = null;
      })
      .addCase(restoreSession.rejected, state => {
        state.restoring = false;
        state.error = 'Could not restore your previous session. Please sign in again.';
      })
      .addCase(login.pending, state => { state.loading = true; state.error = null; })
      .addCase(login.fulfilled, (state, action) => { state.loading = false; state.user = action.payload; })
      .addCase(login.rejected, (state, action) => { state.loading = false; state.error = String(action.payload ?? action.error.message ?? 'Login failed'); })
      .addCase(loginWithGoogle.pending, state => { state.loading = true; state.error = null; })
      .addCase(loginWithGoogle.fulfilled, (state, action) => { state.loading = false; state.user = action.payload; })
      .addCase(loginWithGoogle.rejected, (state, action) => { state.loading = false; state.error = action.error.message ?? 'Google sign-in failed'; })
      .addCase(register.pending, state => { state.loading = true; state.error = null; })
      .addCase(register.fulfilled, state => { state.loading = false; })
      .addCase(register.rejected, (state, action) => { state.loading = false; state.error = String(action.payload ?? action.error.message ?? 'Registration failed'); })
      .addCase(logout.fulfilled, (state, action) => {
        state.user = null;
        state.error = action.payload ? null : 'Signed out locally; the server could not invalidate the session while offline.';
      })
      .addCase(logout.rejected, (state, action) => {
        state.user = null;
        state.error = action.error.message ?? 'Signed out in the app, but secure credentials could not be cleared.';
      });
  },
});

export const { updateAuthenticatedUser, clearAuthenticatedUser } = authSlice.actions;
export const authReducer = authSlice.reducer;
