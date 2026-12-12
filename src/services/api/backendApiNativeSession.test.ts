import { authenticatedRequest, loginWithBackend } from './backendApi';
import { readSessionCredentials, storeSessionCredentials } from '../storage/secureSessionStorage';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  ({
    __esModule: true,
    default: {
      getItem: jest.fn().mockResolvedValue(null),
      setItem: jest.fn().mockResolvedValue(undefined),
      removeItem: jest.fn().mockResolvedValue(undefined),
    },
  }),
);
jest.mock('../storage/secureSessionStorage', () => ({
  clearSessionCredentials: jest.fn().mockResolvedValue(undefined),
  readSessionCredentials: jest.fn().mockResolvedValue(null),
  storeSessionCredentials: jest.fn().mockResolvedValue(undefined),
}));

const user = {
  id: 'backend-user',
  email: 'explorer@example.test',
  fullName: 'Terra Explorer',
};

describe('native backend session credentials', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stores backend tokens from login, sends refresh tokens only to refresh, and retries once with rotated credentials', async () => {
    let credentials: { accessToken: string; refreshToken: string } | null = null;
    jest.mocked(readSessionCredentials).mockImplementation(async () => credentials);
    jest.mocked(storeSessionCredentials).mockImplementation(async next => {
      credentials = next;
    });

    const fetch = jest.spyOn(globalThis, 'fetch');
    let protectedRequests = 0;
    let refreshRequests = 0;
    fetch.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          email: user.email,
          password: 'correct-password',
        });
        return new Response(JSON.stringify({
          user,
          accessToken: 'backend-access-1',
          refreshToken: 'backend-refresh-1',
        }), { status: 200 });
      }
      if (url.endsWith('/auth/refresh')) {
        refreshRequests += 1;
        expect(JSON.parse(String(init?.body))).toEqual({ refreshToken: 'backend-refresh-1' });
        return new Response(JSON.stringify({
          user,
          accessToken: 'backend-access-2',
          refreshToken: 'backend-refresh-2',
        }), { status: 200 });
      }
      protectedRequests += 1;
      const authorization = new Headers(init?.headers).get('Authorization');
      expect(authorization).toBe(protectedRequests === 1 ? 'Bearer backend-access-1' : 'Bearer backend-access-2');
      return new Response('{}', { status: protectedRequests === 1 ? 401 : 200 });
    });

    await expect(loginWithBackend(user.email, 'correct-password')).resolves.toEqual(user);
    await expect(authenticatedRequest('/users/me/favourites')).resolves.toMatchObject({ status: 200 });

    expect(refreshRequests).toBe(1);
    expect(protectedRequests).toBe(2);
    expect(storeSessionCredentials).toHaveBeenNthCalledWith(1, {
      accessToken: 'backend-access-1',
      refreshToken: 'backend-refresh-1',
    });
    expect(storeSessionCredentials).toHaveBeenNthCalledWith(2, {
      accessToken: 'backend-access-2',
      refreshToken: 'backend-refresh-2',
    });
  });

  it('rejects native backend login responses that do not contain both session tokens', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ user }), { status: 200 }),
    );

    await expect(loginWithBackend(user.email, 'correct-password'))
      .rejects.toThrow('The server did not issue valid session credentials.');
    expect(storeSessionCredentials).not.toHaveBeenCalled();
  });
});
