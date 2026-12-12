import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearSessionCredentials,
  readSessionCredentials,
  storeSessionCredentials,
} from '../storage/secureSessionStorage';
import { authProviderMode } from './authProviderMode';

export type ApiUser = {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  createdAt?: string;
};

type TokenResponse = {
  user: ApiUser;
  accessToken?: string;
  refreshToken?: string;
};

const configuredApiUrl = Platform.OS === 'web'
  ? process.env.EXPO_PUBLIC_API_URL
  : process.env.EXPO_PUBLIC_NATIVE_API_URL ?? process.env.EXPO_PUBLIC_API_URL;
export const API_BASE_URL = (configuredApiUrl ?? 'http://localhost:3000/api').replace(/\/$/, '');
const WEB_SIGNOUT_MARKER = 'terraquest.auth.signed-out';
const CACHED_USER_KEY = 'terraquest.auth.cached-user.v1';
let refreshPromise: Promise<TokenResponse | null> | null = null;
let sessionExpirationTask: Promise<void> | null = null;
let sessionExpired = false;
let refreshGeneration = 0;
let backendSessionStatus: 'active' | 'restoring' | 'offline' | 'unauthenticated' | 'expired' = 'restoring';
const sessionExpirationListeners = new Set<() => void>();

export class ApiResponseError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiResponseError';
  }
}

export function onAuthenticatedSessionExpired(listener: () => void): () => void {
  sessionExpirationListeners.add(listener);
  return () => sessionExpirationListeners.delete(listener);
}

export function isBackendSessionReady(): boolean {
  return authProviderMode === 'backend' &&
    backendSessionStatus === 'active' &&
    !sessionExpired;
}

function invalidateSession(): Promise<void> {
  backendSessionStatus = 'expired';
  if (sessionExpired) return Promise.resolve();
  if (!sessionExpirationTask) {
    sessionExpirationTask = (async () => {
      try {
        await clearSessionCredentials();
        await clearCachedAuthenticatedUser();
        if (Platform.OS === 'web') await AsyncStorage.setItem(WEB_SIGNOUT_MARKER, 'true');
      } finally {
        sessionExpired = true;
        sessionExpirationListeners.forEach(listener => listener());
      }
    })().finally(() => {
      sessionExpirationTask = null;
    });
  }
  return sessionExpirationTask;
}

function isApiUser(value: unknown): value is ApiUser {
  if (!value || typeof value !== 'object') return false;
  const user = value as Partial<ApiUser>;
  return typeof user.id === 'string' && typeof user.email === 'string' &&
    typeof user.fullName === 'string';
}

export async function cacheAuthenticatedUser(user: ApiUser): Promise<void> {
  await AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
}

export async function clearCachedAuthenticatedUser(): Promise<void> {
  await AsyncStorage.removeItem(CACHED_USER_KEY);
}

async function readCachedAuthenticatedUser(): Promise<ApiUser | null> {
  const stored = await AsyncStorage.getItem(CACHED_USER_KEY);
  if (!stored) return null;
  try {
    const user: unknown = JSON.parse(stored);
    return isApiUser(user) ? user : null;
  } catch {
    return null;
  }
}

function platformHeaders(): Record<string, string> {
  return Platform.OS === 'web' ? { 'X-Client-Platform': 'web' } : { 'X-Client-Platform': 'native' };
}

async function responseError(response: Response): Promise<Error> {
  if (response.status >= 500) {
    return new ApiResponseError(
      'TerraQuest account services are temporarily unavailable. Please try again shortly.',
      response.status,
    );
  }
  let message = `Request failed (${response.status})`;
  try {
    const body = await response.json() as { message?: string | string[] };
    if (typeof body.message === 'string') message = body.message;
    else if (Array.isArray(body.message)) message = body.message.join(', ');
  } catch {
    // Keep the status-based message for responses without JSON.
  }
  return new ApiResponseError(message, response.status);
}

async function tokenRequest(path: string, body?: unknown): Promise<TokenResponse | null> {
  const credentials = Platform.OS !== 'web' && path === '/auth/refresh'
    ? await readSessionCredentials()
    : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...platformHeaders(),
    },
    body: JSON.stringify({
      ...(body && typeof body === 'object' ? body : {}),
      ...(path === '/auth/refresh' && Platform.OS !== 'web' && credentials?.refreshToken
        ? { refreshToken: credentials.refreshToken }
        : {}),
    }),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw await responseError(response);
  const result = await response.json() as TokenResponse;
  if (!isApiUser(result.user)) throw new Error('The server returned an invalid account session.');
  sessionExpired = false;
  if (Platform.OS !== 'web') {
    if (!result.accessToken?.trim() || !result.refreshToken?.trim()) {
      backendSessionStatus = 'unauthenticated';
      throw new Error('The server did not issue valid session credentials.');
    }
    await storeSessionCredentials({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  }
  backendSessionStatus = 'active';
  return result;
}

export async function registerWithBackend(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<ApiUser> {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...platformHeaders() },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await responseError(response);
  return response.json() as Promise<ApiUser>;
}

export async function loginWithBackend(email: string, password: string): Promise<ApiUser> {
  backendSessionStatus = 'unauthenticated';
  const result = await tokenRequest('/auth/login', { email, password });
  if (!result) throw new Error('Email or password is incorrect');
  await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
  await cacheAuthenticatedUser(result.user);
  return result.user;
}

export async function loginWithGoogleBackend(idToken: string): Promise<ApiUser> {
  if (authProviderMode !== 'backend') {
    throw new Error('Google sign-in requires the TerraQuest backend authentication provider.');
  }
  backendSessionStatus = 'unauthenticated';
  const response = await fetch(`${API_BASE_URL}/auth/google`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...platformHeaders() },
    body: JSON.stringify({ idToken }),
  });
  if (!response.ok) throw await responseError(response);
  const result = await response.json() as TokenResponse;
  if (!isApiUser(result.user)) throw new Error('The server returned an invalid account session.');
  sessionExpired = false;
  if (Platform.OS !== 'web') {
    if (!result.accessToken?.trim() || !result.refreshToken?.trim()) {
      backendSessionStatus = 'unauthenticated';
      throw new Error('The server did not issue valid session credentials.');
    }
    await storeSessionCredentials({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  }
  backendSessionStatus = 'active';
  await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
  await cacheAuthenticatedUser(result.user);
  return result.user;
}


async function refreshSession(): Promise<TokenResponse | null> {
  if (!refreshPromise) {
    refreshPromise = tokenRequest('/auth/refresh', {}).then(result => {
      if (result) refreshGeneration += 1;
      return result;
    }).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function restoreBackendSession(): Promise<ApiUser | null> {
  backendSessionStatus = 'restoring';
  let cachedUser: ApiUser | null = null;
  if (Platform.OS === 'web') {
    if (await AsyncStorage.getItem(WEB_SIGNOUT_MARKER) === 'true') {
      backendSessionStatus = 'unauthenticated';
      return null;
    }
    cachedUser = await readCachedAuthenticatedUser();
    if (!cachedUser) {
      backendSessionStatus = 'unauthenticated';
      return null;
    }
  }
  if (Platform.OS !== 'web' && !(await readSessionCredentials())) {
    backendSessionStatus = 'unauthenticated';
    return null;
  }
  try {
    const response = await authenticatedRequest('/auth/me', { method: 'GET' });
    if (response.status === 401) {
      await invalidateSession();
      return null;
    }
    if (!response.ok) throw await responseError(response);
    const user: unknown = await response.json();
    if (!isApiUser(user)) throw new Error('The server returned an invalid account profile.');
    backendSessionStatus = 'active';
    await cacheAuthenticatedUser(user);
    return user;
  } catch (error) {
    if (
      error instanceof TypeError ||
      (error instanceof ApiResponseError && error.status >= 500)
    ) {
      backendSessionStatus = 'offline';
      return cachedUser ?? readCachedAuthenticatedUser();
    }
    backendSessionStatus = 'unauthenticated';
    throw error;
  }
}

function requiresBackendSession(path: string): boolean {
  return ['/auth/me', '/auth/logout', '/users/me', '/travel', '/ai', '/reels', '/providers']
    .some(prefix => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
}

export async function authenticatedRequest(
  path: string,
  init: RequestInit = {},
  retryAfterRefresh = true,
): Promise<Response> {
  if (authProviderMode === 'dummyjson' && requiresBackendSession(path)) {
    throw new ApiResponseError('This service requires a TerraQuest account.', 401);
  }
  if (requiresBackendSession(path) && path !== '/auth/me') {
    if (backendSessionStatus === 'offline') {
      throw new ApiResponseError('Your saved data is available offline; account sync will resume when you reconnect.', 503);
    }
    if (sessionExpired || backendSessionStatus === 'expired' || backendSessionStatus === 'unauthenticated') {
      throw new ApiResponseError('Your session has expired. Please sign in again.', 401);
    }
    if (backendSessionStatus === 'restoring') {
      throw new ApiResponseError('Your account session is still being restored. Please try again shortly.', 503);
    }
  }
  const requestRefreshGeneration = refreshGeneration;
  const usesBackendSession = authProviderMode === 'backend';
  const credentials = Platform.OS === 'web' || !usesBackendSession
    ? null
    : await readSessionCredentials();
  const headers = new Headers(init.headers);
  headers.set('X-Client-Platform', Platform.OS === 'web' ? 'web' : 'native');
  if (credentials?.accessToken) headers.set('Authorization', `Bearer ${credentials.accessToken}`);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: usesBackendSession ? 'include' : 'omit',
  });
  if (
    response.status !== 401 ||
    !retryAfterRefresh ||
    authProviderMode === 'dummyjson' ||
    !requiresBackendSession(path)
  ) return response;
  if (requestRefreshGeneration !== refreshGeneration) {
    return authenticatedRequest(path, init, false);
  }
  const refreshed = await refreshSession();
  if (!refreshed) {
    await invalidateSession();
    return response;
  }
  return authenticatedRequest(path, init, false);
}

export async function logoutFromBackend(): Promise<boolean> {
  let invalidated = false;
  try {
    const response = await authenticatedRequest('/auth/logout', { method: 'POST', body: '{}' });
    invalidated = response.ok;
  } catch {
    invalidated = false;
  } finally {
    await clearSessionCredentials();
    await clearCachedAuthenticatedUser();
    backendSessionStatus = 'unauthenticated';
    if (Platform.OS === 'web') {
      if (invalidated) await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
      else await AsyncStorage.setItem(WEB_SIGNOUT_MARKER, 'true');
    }
  }
  return invalidated;
}

export async function authenticatedJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await authenticatedRequest(path, { ...init, headers });
  if (!response.ok) throw await responseError(response);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
