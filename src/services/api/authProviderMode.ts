export type AuthProviderMode = 'backend' | 'dummyjson';

export const authProviderMode: AuthProviderMode =
  process.env.EXPO_PUBLIC_AUTH_PROVIDER?.toLowerCase() === 'dummyjson'
    ? 'dummyjson'
    : 'backend';
