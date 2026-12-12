import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loginWithDummyJson,
  logoutFromDummyJson,
  registerWithDummyJson,
  restoreDummyJsonSession,
} from './dummyJsonAuth';
import {
  clearSessionCredentials,
  readSessionCredentials,
  storeSessionCredentials,
} from '../storage/secureSessionStorage';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../storage/secureSessionStorage', () => ({
  clearSessionCredentials: jest.fn().mockResolvedValue(undefined),
  readSessionCredentials: jest.fn().mockResolvedValue({
    accessToken: 'expired-access',
    refreshToken: 'valid-refresh',
  }),
  storeSessionCredentials: jest.fn().mockResolvedValue(undefined),
}));

const user = {
  id: 7,
  email: 'emily@example.test',
  username: 'emilys',
  firstName: 'Emily',
  lastName: 'Johnson',
};

describe('DummyJSON assignment authentication provider', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it('uses the real login endpoint and saves its tokens through the namespaced secure store', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ...user, accessToken: 'access-1', refreshToken: 'refresh-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(loginWithDummyJson('emilys', 'emilyspass')).resolves.toEqual({
      id: 'dummyjson:7',
      email: 'emily@example.test',
      fullName: 'Emily Johnson',
    });
    expect(storeSessionCredentials).toHaveBeenCalledWith(
      { accessToken: 'access-1', refreshToken: 'refresh-1' },
      'dummyjson',
    );
    expect(await AsyncStorage.getItem('terraquest.auth.dummyjson.cached-user.v1')).not.toBeNull();
  });

  it('posts simulated registration without treating the returned user as a persistent session', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(user), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(registerWithDummyJson({
      fullName: 'Emily Johnson',
      email: user.email,
      password: 'AssignmentTest123!',
      confirmPassword: 'AssignmentTest123!',
    })).resolves.toMatchObject({ id: 'dummyjson:7', fullName: 'Emily Johnson' });

    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe('https://dummyjson.com/users/add');
    expect(JSON.parse(String(init?.body))).not.toHaveProperty('confirmPassword');
    expect(storeSessionCredentials).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('terraquest.auth.dummyjson.cached-user.v1')).toBeNull();
  });

  it('deduplicates expired-token refreshes and restores the session from DummyJSON', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch');
    let profileRequests = 0;
    let refreshRequests = 0;
    fetch.mockImplementation(async input => {
      if (String(input).endsWith('/auth/refresh')) {
        refreshRequests += 1;
        return new Response(JSON.stringify({ accessToken: 'access-2', refreshToken: 'refresh-2' }), { status: 200 });
      }
      profileRequests += 1;
      return new Response(JSON.stringify(profileRequests <= 2 ? { message: 'Expired' } : user), {
        status: profileRequests <= 2 ? 401 : 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const restored = await Promise.all([restoreDummyJsonSession(), restoreDummyJsonSession()]);

    expect(restored).toEqual([
      { id: 'dummyjson:7', email: 'emily@example.test', fullName: 'Emily Johnson' },
      { id: 'dummyjson:7', email: 'emily@example.test', fullName: 'Emily Johnson' },
    ]);
    expect(refreshRequests).toBe(1);
    expect(profileRequests).toBe(4);
    expect(readSessionCredentials).toHaveBeenCalledWith('dummyjson');
    expect(storeSessionCredentials).toHaveBeenCalledWith(
      { accessToken: 'access-2', refreshToken: 'refresh-2' },
      'dummyjson',
    );
  });

  it('keeps the cached local profile when the provider is unreachable', async () => {
    await AsyncStorage.setItem(
      'terraquest.auth.dummyjson.cached-user.v1',
      JSON.stringify({ id: 'dummyjson:7', email: user.email, fullName: 'Emily Johnson' }),
    );
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network unavailable'));

    await expect(restoreDummyJsonSession()).resolves.toEqual({
      id: 'dummyjson:7',
      email: user.email,
      fullName: 'Emily Johnson',
    });
    expect(clearSessionCredentials).not.toHaveBeenCalled();
  });

  it('clears local secure credentials even when remote logout is unavailable', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network unavailable'));

    await expect(logoutFromDummyJson()).resolves.toBe(false);
    expect(clearSessionCredentials).toHaveBeenCalledWith('dummyjson');
    expect(await AsyncStorage.getItem('terraquest.auth.dummyjson.cached-user.v1')).toBeNull();
  });
});
