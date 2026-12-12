import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  authenticatedRequest,
  loginWithBackend,
  loginWithGoogleBackend,
  onAuthenticatedSessionExpired,
  restoreBackendSession,
} from './backendApi';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../storage/secureSessionStorage', () => ({
  clearSessionCredentials: jest.fn().mockResolvedValue(undefined),
  readSessionCredentials: jest.fn().mockResolvedValue(null),
  storeSessionCredentials: jest.fn().mockResolvedValue(undefined),
}));

const cachedUser = {
  id: 'user-1',
  email: 'explorer@example.test',
  fullName: 'Terra Explorer',
};

describe('backend authentication requests', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
    const login = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user: cachedUser }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await loginWithBackend(cachedUser.email, 'password');
    login.mockRestore();
  });

  it('shares one refresh request and clears an expired web session after a 401', async () => {
    await AsyncStorage.setItem('terraquest.auth.cached-user.v1', JSON.stringify(cachedUser));
    const fetch = jest.spyOn(globalThis, 'fetch');
    let refreshRequests = 0;
    fetch.mockImplementation(async input => {
      if (String(input).endsWith('/auth/refresh')) refreshRequests += 1;
      return new Response(JSON.stringify({ message: 'Session expired' }), { status: 401 });
    });
    const expired = jest.fn();
    const unsubscribe = onAuthenticatedSessionExpired(expired);

    const responses = await Promise.all([
      authenticatedRequest('/travel/trips'),
      authenticatedRequest('/travel/emergency-contacts'),
    ]);

    expect(responses.map(response => response.status)).toEqual([401, 401]);
    expect(refreshRequests).toBe(1);
    expect(expired).toHaveBeenCalledTimes(1);
    await expect(AsyncStorage.getItem('terraquest.auth.cached-user.v1')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('terraquest.auth.signed-out')).resolves.toBe('true');
    const callsAfterExpiration = fetch.mock.calls.length;
    await expect(authenticatedRequest('/users/me/favourites')).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(callsAfterExpiration);
    unsubscribe();
  });

  it('keeps the cached profile when session restoration hits a temporary server failure', async () => {
    await AsyncStorage.setItem('terraquest.auth.cached-user.v1', JSON.stringify(cachedUser));
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Account services are temporarily unavailable.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(restoreBackendSession()).resolves.toEqual(cachedUser);
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(AsyncStorage.getItem('terraquest.auth.cached-user.v1')).resolves.toBe(JSON.stringify(cachedUser));
    await expect(authenticatedRequest('/travel/trips')).rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not send protected requests while authentication restoration is in progress', async () => {
    let releaseRestore!: (response: Response) => void;
    let restoreStarted!: () => void;
    const started = new Promise<void>(resolve => { restoreStarted = resolve; });
    const restoreResponse = new Promise<Response>(resolve => { releaseRestore = resolve; });
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      restoreStarted();
      return restoreResponse;
    });

    const restoration = restoreBackendSession();
    await started;
    await expect(authenticatedRequest('/travel/emergency-contacts'))
      .rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);

    releaseRestore(new Response(JSON.stringify(cachedUser), { status: 200 }));
    await expect(restoration).resolves.toEqual(cachedUser);
  });

  it('retries protected requests once after a successful shared refresh', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch');
    let refreshRequests = 0;
    let protectedRequests = 0;
    fetch.mockImplementation(async input => {
      if (String(input).endsWith('/auth/refresh')) {
        refreshRequests += 1;
        return new Response(JSON.stringify({ user: cachedUser }), { status: 200 });
      }
      protectedRequests += 1;
      return new Response('{}', { status: protectedRequests <= 2 ? 401 : 200 });
    });

    const responses = await Promise.all([
      authenticatedRequest('/travel/trips'),
      authenticatedRequest('/travel/emergency-contacts'),
    ]);

    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(refreshRequests).toBe(1);
    expect(protectedRequests).toBe(4);
  });

  it('reuses a completed refresh when another protected request returns 401 later', async () => {
    let releaseSecondRequest!: (response: Response) => void;
    let secondRequestStarted!: () => void;
    const secondStarted = new Promise<void>(resolve => { secondRequestStarted = resolve; });
    const delayedSecondResponse = new Promise<Response>(resolve => { releaseSecondRequest = resolve; });
    const fetch = jest.spyOn(globalThis, 'fetch');
    let refreshRequests = 0;
    let firstPathRequests = 0;
    let secondPathRequests = 0;
    fetch.mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshRequests += 1;
        return new Response(JSON.stringify({ user: cachedUser }), { status: 200 });
      }
      if (url.endsWith('/travel/first')) {
        firstPathRequests += 1;
        return new Response('{}', { status: firstPathRequests === 1 ? 401 : 200 });
      }
      if (url.endsWith('/travel/second')) {
        secondPathRequests += 1;
        if (secondPathRequests === 1) {
          secondRequestStarted();
          return delayedSecondResponse;
        }
        return new Response('{}', { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });

    const first = authenticatedRequest('/travel/first');
    const second = authenticatedRequest('/travel/second');
    await secondStarted;
    await expect(first).resolves.toMatchObject({ status: 200 });
    releaseSecondRequest(new Response('{}', { status: 401 }));

    await expect(second).resolves.toMatchObject({ status: 200 });
    expect(refreshRequests).toBe(1);
    expect(firstPathRequests).toBe(2);
    expect(secondPathRequests).toBe(2);
  });

  it('uses the single /api prefix and presents 5xx login failures without internal server wording', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 500, message: 'Internal server error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(loginWithBackend('explorer@example.test', 'wrong-password'))
      .rejects.toThrow('TerraQuest account services are temporarily unavailable. Please try again shortly.');

    expect(String(fetch.mock.calls[0]?.[0])).toMatch(/\/api\/auth\/login$/);
  });

  it('sends Google identity tokens only to the backend and persists its authenticated profile', async () => {
    const user = { ...cachedUser, avatarUrl: 'https://lh3.googleusercontent.com/photo' };
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(loginWithGoogleBackend('google-id-token')).resolves.toEqual(user);

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/google$/),
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ idToken: 'google-id-token' }),
      }),
    );
    await expect(AsyncStorage.getItem('terraquest.auth.cached-user.v1')).resolves.toBe(JSON.stringify(user));
  });
});
