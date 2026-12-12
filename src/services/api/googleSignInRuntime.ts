import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

export function isExpoGoAndroid(): boolean {
  return Platform.OS === 'android' &&
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

export async function resetGoogleSignInIfSupported(): Promise<void> {
  if (Platform.OS !== 'android' || isExpoGoAndroid()) return;

  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  await GoogleSignin.signOut();
}
