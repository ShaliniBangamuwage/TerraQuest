import { resetGoogleSignInIfSupported } from './googleSignInRuntime';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'storeClient' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('@react-native-google-signin/google-signin', () => {
  throw new Error('Native Google Sign-In must not load in Expo Go.');
});

describe('Google Sign-In runtime support', () => {
  it('skips loading the unavailable native module in Expo Go', async () => {
    await expect(resetGoogleSignInIfSupported()).resolves.toBeUndefined();
  });
});
