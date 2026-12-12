import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SESSION_KEY = 'terraquest.auth.session';
export type SessionProvider = 'backend' | 'dummyjson';

function sessionKey(provider: SessionProvider = 'backend'): string {
  return provider === 'dummyjson' ? `${SESSION_KEY}.dummyjson` : SESSION_KEY;
}

export type SessionCredentials = {
  accessToken: string;
  refreshToken: string;
};

export async function storeSessionCredentials(
  credentials: SessionCredentials,
  provider: SessionProvider = 'backend',
): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.setItemAsync(sessionKey(provider), JSON.stringify(credentials));
}

export async function readSessionCredentials(
  provider: SessionProvider = 'backend',
): Promise<SessionCredentials | null> {
  const serialized =
    Platform.OS === 'web'
      ? null
      : await SecureStore.getItemAsync(sessionKey(provider));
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

export async function clearSessionCredentials(provider: SessionProvider = 'backend'): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.deleteItemAsync(sessionKey(provider));
}
