import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';
import { FontAwesome } from '@expo/vector-icons';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { API_BASE_URL } from '../../services/api/backendApi';
import { authProviderMode } from '../../services/api/authProviderMode';
import { loginWithGoogle } from './authSlice';
import { isExpoGoAndroid } from '../../services/api/googleSignInRuntime';
import { useTheme } from '../../theme/ThemeProvider';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? '';

export function GoogleSignInButton() {
  const { colors, radii, spacing, typography } = useTheme();
  const dispatch = useAppDispatch();
  const loading = useAppSelector(state => state.auth.loading);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [checkingServer, setCheckingServer] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const canCheckServer = !!webClientId && authProviderMode === 'backend';
  const checking = canCheckServer && checkingServer;
  const runningInExpoGo = isExpoGoAndroid();

  useEffect(() => {
    if (!canCheckServer) return;

    const controller = new AbortController();
    let active = true;
    void fetch(
      `${API_BASE_URL}/auth/google/config?clientId=${encodeURIComponent(webClientId)}`,
      { signal: controller.signal },
    ).then(async response => {
      if (!response.ok) return;
      const result = await response.json() as { enabled?: boolean };
      if (active) setServerEnabled(result.enabled === true);
    }).catch(error => {
      if (active && error instanceof Error && error.name !== 'AbortError') {
        setServerEnabled(false);
      }
    }).finally(() => {
      if (active) setCheckingServer(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [canCheckServer]);

  const configured = !!webClientId && serverEnabled && authProviderMode === 'backend';
  const disabled = !configured || checking || loading || runningInExpoGo;

  if (Platform.OS === 'web') {
    return (
      <WebGoogleSignInButton
        configured={configured}
        disabled={disabled}
        loading={loading}
        localError={localError}
        setLocalError={setLocalError}
        dispatchGoogleLogin={idToken => dispatch(loginWithGoogle({ idToken }))}
        colors={colors}
        radii={radii}
        spacing={spacing}
        typography={typography}
      />
    );
  }

  if (Platform.OS !== 'android') return null;

  async function signInWithGoogle() {
    if (isExpoGoAndroid()) {
      setLocalError('Google sign-in is unavailable in Expo Go. Use email and password instead.');
      return;
    }
    if (disabled) return;
    setLocalError(null);
    try {
      const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({ webClientId, offlineAccess: false });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      const response = result as {
        type?: string;
        data?: { idToken?: string | null };
        idToken?: string | null;
      };
      if (response.type === 'cancelled') return;
      const idToken = response.data?.idToken ?? response.idToken;
      if (!idToken) throw new Error('Google did not return an identity token. Please try again.');
      const action = await dispatch(loginWithGoogle({ idToken }));
      if (loginWithGoogle.rejected.match(action)) {
        setLocalError(action.error.message ?? 'Google sign-in could not be completed.');
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : '';
      if (code === 'SIGN_IN_CANCELLED') return;
      setLocalError(error instanceof Error ? error.message : 'Google sign-in could not be completed.');
    }
  }

  return (
    <View style={{ gap: spacing[8] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => void signInWithGoogle()}
        style={({ pressed }) => ({
          minHeight: 52,
          width: '100%',
          borderRadius: radii[14],
          borderWidth: 1,
          borderColor: '#DADCE0',
          backgroundColor: '#FFFFFF',
          opacity: disabled ? 0.6 : pressed ? 0.82 : 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing[12],
        })}
      >
        {loading || checking ? (
          <ActivityIndicator color="#4285F4" />
        ) : (
          <FontAwesome name="google" size={18} color="#4285F4" />
        )}
        <Text style={{ color: '#202124', fontFamily: typography.body, fontWeight: '600', fontSize: 15 }}>
          Continue with Google
        </Text>
      </Pressable>
      {localError ? (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 13 }}>{localError}</Text>
      ) : null}
      {runningInExpoGo ? (
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
          Google sign-in needs an Android development build; it is not available in Expo Go.
        </Text>
      ) : null}
      {!configured && !runningInExpoGo ? (
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
          Google sign-in is unavailable until its client and backend are configured.
        </Text>
      ) : null}
      {configured ? (
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' }}>
          Google shares your name, email, and profile photo with TerraQuest.
        </Text>
      ) : null}
    </View>
  );
}

type WebGoogleSignInButtonProps = {
  configured: boolean;
  disabled: boolean;
  loading: boolean;
  localError: string | null;
  setLocalError: (value: string | null) => void;
  dispatchGoogleLogin: (idToken: string) => Promise<unknown>;
  colors: ReturnType<typeof useTheme>['colors'];
  radii: ReturnType<typeof useTheme>['radii'];
  spacing: ReturnType<typeof useTheme>['spacing'];
  typography: ReturnType<typeof useTheme>['typography'];
};

function WebGoogleSignInButton(props: WebGoogleSignInButtonProps) {
  const { configured, ...buttonProps } = props;
  if (!configured || !webClientId) {
    return (
      <View style={{ gap: props.spacing[8] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          accessibilityState={{ disabled: true }}
          disabled
          style={{
            minHeight: 52,
            width: '100%',
            borderRadius: props.radii[14],
            borderWidth: 1,
            borderColor: '#DADCE0',
            backgroundColor: '#FFFFFF',
            opacity: 0.6,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: props.spacing[12],
          }}
        >
          <FontAwesome name="google" size={18} color="#4285F4" />
          <Text style={{ color: '#202124', fontFamily: props.typography.body, fontWeight: '600', fontSize: 15 }}>
            Continue with Google
          </Text>
        </Pressable>
        <Text style={{ color: props.colors.secondary, fontSize: 12, lineHeight: 18 }}>
          Google sign-in is unavailable until its client and backend are configured.
        </Text>
        {props.localError ? (
          <Text accessibilityRole="alert" style={{ color: props.colors.error, fontSize: 13 }}>{props.localError}</Text>
        ) : null}
      </View>
    );
  }
  return <ConfiguredWebGoogleSignInButton {...buttonProps} clientId={webClientId} />;
}

function ConfiguredWebGoogleSignInButton({
  disabled,
  loading,
  localError,
  setLocalError,
  dispatchGoogleLogin,
  colors,
  radii,
  spacing,
  typography,
  clientId,
}: Omit<WebGoogleSignInButtonProps, 'configured'> & { clientId: string }) {
  const redirectUri = process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI?.trim();
  const [request, response, promptAsync] = useIdTokenAuthRequest(
    {
      webClientId: clientId,
      ...(redirectUri ? { redirectUri } : {}),
      scopes: ['openid', 'profile', 'email'],
    },
    { path: 'auth/callback' },
  );
  const consumedToken = useRef<string | null>(null);

  useEffect(() => {
    if (response?.type === 'error') {
      setLocalError(response.error?.message ?? 'Google sign-in could not be completed.');
      return;
    }
    if (response?.type !== 'success') return;
    const idToken = response.params.id_token;
    if (!idToken || consumedToken.current === idToken) {
      if (!idToken) setLocalError('Google did not return an identity token. Please try again.');
      return;
    }
    consumedToken.current = idToken;
    setLocalError(null);
    void dispatchGoogleLogin(idToken).then(action => {
      if (
        action &&
        typeof action === 'object' &&
        'type' in action &&
        typeof action.type === 'string' &&
        action.type.endsWith('/rejected')
      ) {
        setLocalError('Google sign-in could not be completed. Please try again.');
      }
    });
  }, [dispatchGoogleLogin, response, setLocalError]);

  async function signIn() {
    setLocalError(null);
    try {
      const result = await promptAsync();
      if (result.type === 'error') {
        setLocalError(result.error?.message ?? 'Google sign-in could not be completed.');
      }
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'Google sign-in could not be completed.');
    }
  }

  const buttonDisabled = disabled || !request;
  return (
    <View style={{ gap: spacing[8] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ disabled: buttonDisabled }}
        disabled={buttonDisabled}
        onPress={() => void signIn()}
        style={({ pressed }) => ({
          minHeight: 52,
          width: '100%',
          borderRadius: radii[14],
          borderWidth: 1,
          borderColor: '#DADCE0',
          backgroundColor: '#FFFFFF',
          opacity: buttonDisabled ? 0.6 : pressed ? 0.82 : 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing[12],
        })}
      >
        {loading ? (
          <ActivityIndicator color="#4285F4" />
        ) : (
          <FontAwesome name="google" size={18} color="#4285F4" />
        )}
        <Text style={{ color: '#202124', fontFamily: typography.body, fontWeight: '600', fontSize: 15 }}>
          Continue with Google
        </Text>
      </Pressable>
      <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' }}>
        Google shares your name, email, and profile photo with TerraQuest.
      </Text>
      {localError ? (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 13 }}>{localError}</Text>
      ) : null}
    </View>
  );
}
