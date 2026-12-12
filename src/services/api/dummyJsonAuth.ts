import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiUser } from './backendApi';
import {
  clearSessionCredentials,
  readSessionCredentials,
  storeSessionCredentials,
  type SessionCredentials,
} from '../storage/secureSessionStorage';

const API_URL = 'https://dummyjson.com';
const CACHED_USER_KEY = 'terraquest.auth.dummyjson.cached-user.v1';

type AuthInput = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
};

type DummyJsonUser = {
  id: number | string;
  email: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  accessToken?: string;
  refreshToken?: string;
};

let refreshPromise: Promise<SessionCredentials | null> | null = null;

function isDummyJsonUser(value: unknown): value is DummyJsonUser {
  if (!value || typeof value !== 'object') return false;
  const user = value as Partial<DummyJsonUser>;
  return (typeof user.id === 'number' || typeof user.id === 'string') &&
    typeof user.email === 'string';
}

function toApiUser(user: DummyJsonUser): ApiUser {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return {
    id: `dummyjson:${user.id}`,
    email: user.email,
    fullName: fullName || user.username || user.email,
  };
}

async function responseError(response: Response): Promise<Error> {
  let message = `DummyJSON request failed (${response.status})`;
  try {
    const body = await response.json() as { message?: string | string[] };
    if (typeof body.message === 'string') message = body.message;
    else if (Array.isArray(body.message)) message = body.message.join(', ');
  } catch {
    // Keep the status-based message for responses without JSON.
  }
  const error = new Error(message);
  Object.assign(error, { status: response.status });
  return error;
}

async function cacheUser(user: ApiUser): Promise<void> {
  await AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
}

async function readCachedUser(): Promise<ApiUser | null> {
  const value = await AsyncStorage.getItem(CACHED_USER_KEY);
  if (!value) return null;
  try {
    const user: unknown = JSON.parse(value);
    if (!user || typeof user !== 'object') return null;
    const record = user as Partial<ApiUser>;
    return typeof record.id === 'string' &&
      typeof record.email === 'string' &&
      typeof record.fullName === 'string'
      ? record as ApiUser
      : null;
  } catch {
    return null;
  }
}

async function refreshSession(refreshToken: string): Promise<SessionCredentials | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (response.status === 401) return null;
      if (!response.ok) throw await responseError(response);
      const result = await response.json() as Partial<SessionCredentials>;
      if (typeof result.accessToken !== 'string' || typeof result.refreshToken !== 'string') {
        throw new Error('DummyJSON returned an invalid refreshed session.');
      }
      const credentials = { accessToken: result.accessToken, refreshToken: result.refreshToken };
      await storeSessionCredentials(credentials, 'dummyjson');
      return credentials;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function requestCurrentUser(accessToken: string): Promise<Response> {
  return fetch(`${API_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function loginWithDummyJson(username: string, password: string): Promise<ApiUser> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, expiresInMins: 30 }),
  });
  if (!response.ok) throw await responseError(response);
  const result: unknown = await response.json();
  if (
    !isDummyJsonUser(result) ||
    typeof result.accessToken !== 'string' ||
    typeof result.refreshToken !== 'string'
  ) {
    throw new Error('DummyJSON returned an invalid login response.');
  }
  const user = toApiUser(result);
  await storeSessionCredentials({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
  }, 'dummyjson');
  await cacheUser(user);
  return user;
}

export async function registerWithDummyJson(input: AuthInput): Promise<ApiUser> {
  const [firstName, ...lastNames] = input.fullName.trim().split(/\s+/);
  const localPart = input.email.split('@')[0] ?? 'explorer';
  const username = `${localPart.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 20) || 'explorer'}-${Date.now().toString(36)}`;
  const response = await fetch(`${API_URL}/users/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName,
      lastName: lastNames.join(' '),
      username,
      email: input.email,
      password: input.password,
    }),
  });
  if (!response.ok) throw await responseError(response);
  const result: unknown = await response.json();
  if (!isDummyJsonUser(result)) {
    throw new Error('DummyJSON returned an invalid simulated registration response.');
  }
  return toApiUser(result);
}

export async function restoreDummyJsonSession(): Promise<ApiUser | null> {
  const credentials = await readSessionCredentials('dummyjson');
  if (!credentials) return null;
  const cachedUser = await readCachedUser();

  try {
    let response = await requestCurrentUser(credentials.accessToken);
    if (response.status === 401) {
      const refreshed = await refreshSession(credentials.refreshToken);
      if (!refreshed) {
        await clearSessionCredentials('dummyjson');
        await AsyncStorage.removeItem(CACHED_USER_KEY);
        return null;
      }
      response = await requestCurrentUser(refreshed.accessToken);
    }
    if (response.status === 401) {
      await clearSessionCredentials('dummyjson');
      await AsyncStorage.removeItem(CACHED_USER_KEY);
      return null;
    }
    if (!response.ok) throw await responseError(response);
    const result: unknown = await response.json();
    if (!isDummyJsonUser(result)) throw new Error('DummyJSON returned an invalid account profile.');
    const user = toApiUser(result);
    await cacheUser(user);
    return user;
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error
      ? Number(error.status)
      : undefined;
    if (error instanceof TypeError || (status !== undefined && status >= 500)) return cachedUser;
    throw error;
  }
}

export async function logoutFromDummyJson(): Promise<boolean> {
  let invalidated = false;
  try {
    const credentials = await readSessionCredentials('dummyjson');
    if (credentials) {
      const response = await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      invalidated = response.ok;
    }
  } catch {
    invalidated = false;
  } finally {
    await clearSessionCredentials('dummyjson');
    await AsyncStorage.removeItem(CACHED_USER_KEY);
  }
  return invalidated;
}
