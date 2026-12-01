import { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

interface GoogleSignInButtonProps {
  onIdToken: (idToken: string) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const hasClientId = Boolean(webClientId || androidClientId || iosClientId);

export default function GoogleSignInButton({
  onIdToken,
  onError,
  disabled = false,
}: GoogleSignInButtonProps) {
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId,
    androidClientId,
    iosClientId,
    scopes: ['openid', 'profile', 'email'],
  });

  useEffect(() => {
    if (response?.type !== 'success') return;

    const idToken =
      response.authentication?.idToken ?? response.params?.id_token;
    if (idToken) {
      onIdToken(idToken);
    } else {
      onError('Google did not return an ID token. Check the OAuth client setup.');
    }
  }, [onError, onIdToken, response]);

  if (!hasClientId) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      disabled={disabled || !request}
      onPress={() => {
        promptAsync().catch((error: unknown) => {
          onError(
            error instanceof Error
              ? error.message
              : 'Google sign-in could not be started.',
          );
        });
      }}
      style={({ pressed }) => [
        styles.button,
        (disabled || !request) && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {request ? null : <ActivityIndicator color="#101D32" size="small" />}
      <Text style={styles.buttonText}>Continue with Google</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    marginTop: 12,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  buttonText: {
    color: '#101D32',
    fontSize: 13,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
});
