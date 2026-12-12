import { clearSessionCredentials, readSessionCredentials, storeSessionCredentials } from '../storage/secureSessionStorage';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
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
  readSessionCredentials: jest.fn().mockResolvedValue({
    accessToken: 'existing-backend-access',
    refreshToken: 'existing-backend-refresh',
  }),
  storeSessionCredentials: jest.fn().mockResolvedValue(undefined),
}));

describe('backend API isolation in DummyJSON authentication mode', () => {
  it('does not send or refresh an unrelated backend session', async () => {
    jest.doMock('./authProviderMode', () => ({ authProviderMode: 'dummyjson' }));

    let authenticatedRequest!: typeof import('./backendApi').authenticatedRequest;
    jest.isolateModules(() => {
      authenticatedRequest = require('./backendApi').authenticatedRequest;
    });

    const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
    const request = jest.fn().mockResolvedValue(new Response('{}', { status: 401 }));
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: request,
    });

    try {
      await expect(authenticatedRequest('/travel/trips'))
        .rejects.toMatchObject({ status: 401 });
      expect(request).not.toHaveBeenCalled();
      expect(readSessionCredentials).not.toHaveBeenCalled();
      expect(storeSessionCredentials).not.toHaveBeenCalled();
      expect(clearSessionCredentials).not.toHaveBeenCalled();
    } finally {
      if (fetchDescriptor) Object.defineProperty(globalThis, 'fetch', fetchDescriptor);
      else Reflect.deleteProperty(globalThis, 'fetch');
      jest.dontMock('./authProviderMode');
    }
  });
});
