import { AppState, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearSessionCredentials,
  readSessionCredentials,
  storeSessionCredentials,
} from '../storage/secureSessionStorage';

export type ApiUser = {
  id: string;
  email: string;
  fullName: string;
  createdAt?: string;
};

type TokenResponse = {
  user: ApiUser;
  accessToken?: string;
  refreshToken?: string;
};

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api'
).replace(/\/$/, '');
const WEB_SIGNOUT_MARKER = 'terraquest.auth.signed-out';
const CACHED_USER_KEY = 'terraquest.auth.cached-user.v1';
let refreshPromise: Promise<TokenResponse | null> | null = null;

export class ApiResponseError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiResponseError';
  }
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
  const credentials = Platform.OS === 'web' ? null : await readSessionCredentials();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...platformHeaders(),
    },
    body: JSON.stringify({
      ...(body && typeof body === 'object' ? body : {}),
      ...(Platform.OS !== 'web' && credentials?.refreshToken
        ? { refreshToken: credentials.refreshToken }
        : {}),
    }),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw await responseError(response);
  const result = await response.json() as TokenResponse;
  if (Platform.OS !== 'web' && result.accessToken && result.refreshToken) {
    await storeSessionCredentials({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  }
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
  const result = await tokenRequest('/auth/login', { email, password });
  if (!result) throw new Error('Email or password is incorrect');
  await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
  await cacheAuthenticatedUser(result.user);
  return result.user;
}

export async function loginWithGoogle(): Promise<ApiUser | null> {
  const nativeClient = Platform.OS !== 'web';
  const response = await fetch(`${API_BASE_URL}/auth/google/start`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...platformHeaders() },
    body: '{}',
  });
  if (!response.ok) throw await responseError(response);
  const start = await response.json() as { authorizationUrl?: string; completionToken?: string };
  if (!start.authorizationUrl) throw new Error('Google sign-in could not be started.');

  if (!nativeClient) {
    if (typeof window === 'undefined') throw new Error('Google sign-in is unavailable in this browser.');
    await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
    window.location.assign(start.authorizationUrl);
    return null;
  }
  if (!start.completionToken) throw new Error('Google sign-in could not be completed securely.');

  await Linking.openURL(start.authorizationUrl);
  const deadline = Date.now() + 9 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    if (AppState.currentState !== 'active') continue;
    const completion = await fetch(`${API_BASE_URL}/auth/google/complete`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...platformHeaders() },
      body: JSON.stringify({ completionToken: start.completionToken }),
    });
    if (completion.status === 202) continue;
    if (!completion.ok) throw await responseError(completion);
    const result = await completion.json() as TokenResponse;
    if (!result.user || !result.accessToken || !result.refreshToken) {
      throw new Error('Google sign-in returned an incomplete TerraQuest session.');
    }
    await storeSessionCredentials({ accessToken: result.accessToken, refreshToken: result.refreshToken });
    await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
    await cacheAuthenticatedUser(result.user);
    return result.user;
  }
  throw new Error('Google sign-in expired. Return to TerraQuest and try again.');
}

async function refreshSession(): Promise<TokenResponse | null> {
  if (!refreshPromise) {
    refreshPromise = tokenRequest('/auth/refresh', {}).finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function restoreBackendSession(): Promise<ApiUser | null> {
  if (Platform.OS === 'web' && await AsyncStorage.getItem(WEB_SIGNOUT_MARKER) === 'true') return null;
  if (Platform.OS !== 'web' && !(await readSessionCredentials())) return null;
  try {
    const response = await authenticatedRequest('/auth/me', { method: 'GET' });
    if (response.status === 401) {
      await clearSessionCredentials();
      await clearCachedAuthenticatedUser();
      return null;
    }
    if (!response.ok) throw await responseError(response);
    const user: unknown = await response.json();
    if (!isApiUser(user)) throw new Error('The server returned an invalid account profile.');
    await cacheAuthenticatedUser(user);
    return user;
  } catch (error) {
    if (error instanceof TypeError) return readCachedAuthenticatedUser();
    throw error;
  }
}

export async function authenticatedRequest(
  path: string,
  init: RequestInit = {},
  retryAfterRefresh = true,
): Promise<Response> {
  const credentials = Platform.OS === 'web' ? null : await readSessionCredentials();
  const headers = new Headers(init.headers);
  headers.set('X-Client-Platform', Platform.OS === 'web' ? 'web' : 'native');
  if (credentials?.accessToken) headers.set('Authorization', `Bearer ${credentials.accessToken}`);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  if (response.status !== 401 || !retryAfterRefresh) return response;
  const refreshed = await refreshSession();
  if (!refreshed) {
    if (Platform.OS !== 'web') await clearSessionCredentials();
    return response;
  }
  return authenticatedRequest(path, init, false);
}

export async function logoutFromBackend(): Promise<boolean> {
  let invalidated = false;
  try {
    const response = await authenticatedRequest('/auth/logout', { method: 'POST', body: '{}' });
    invalidated = response.ok;
    return invalidated;
  } catch {
    return false;
  } finally {
    await clearSessionCredentials();
    await clearCachedAuthenticatedUser();
    if (Platform.OS === 'web') {
      if (invalidated) await AsyncStorage.removeItem(WEB_SIGNOUT_MARKER);
      else await AsyncStorage.setItem(WEB_SIGNOUT_MARKER, 'true');
    }
  }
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
