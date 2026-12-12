import {
  loginWithBackend,
  logoutFromBackend,
  registerWithBackend,
  restoreBackendSession,
} from './backendApi';
import {
  loginWithDummyJson,
  logoutFromDummyJson,
  registerWithDummyJson,
  restoreDummyJsonSession,
} from './dummyJsonAuth';
import { authProviderMode } from './authProviderMode';

export { authProviderMode } from './authProviderMode';

export const authProvider = authProviderMode === 'dummyjson'
  ? {
      login: loginWithDummyJson,
      logout: logoutFromDummyJson,
      register: registerWithDummyJson,
      restoreSession: restoreDummyJsonSession,
    }
  : {
      login: loginWithBackend,
      logout: logoutFromBackend,
      register: registerWithBackend,
      restoreSession: restoreBackendSession,
    };
