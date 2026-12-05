import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SESSION_KEY = 'terraquest.auth.session';

export type SessionCredentials = {
  accessToken: string;
  refreshToken: string;
};

export async function storeSessionCredentials(credentials: SessionCredentials): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(credentials));
}

export async function readSessionCredentials(): Promise<SessionCredentials | null> {
  const serialized =
    Platform.OS === 'web'
      ? null
      : await SecureStore.getItemAsync(SESSION_KEY);
  if (serialized === null) {
    return null;
  }

  const value: unknown = JSON.parse(serialized);
  if (
    typeof value !== 'object' ||
    value === null ||
    !('accessToken' in value) ||
    !('refreshToken' in value) ||
    typeof value.accessToken !== 'string' ||
    typeof value.refreshToken !== 'string'
  ) {
    throw new Error('Stored TerraQuest session credentials are invalid');
  }

  return { accessToken: value.accessToken, refreshToken: value.refreshToken };
}

export async function clearSessionCredentials(): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
