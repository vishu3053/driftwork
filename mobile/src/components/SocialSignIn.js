// "Continue with Google" and "Sign in with Apple".
//
// Both need setup before they appear (see "Social sign-in" in the README):
// - Google: OAuth client IDs in EXPO_PUBLIC_GOOGLE_{WEB,IOS,ANDROID}_CLIENT_ID (and the same IDs in
//   the server's GOOGLE_CLIENT_IDS). Without the ID for this platform the button is hidden.
// - Apple: iOS only, on a device or simulator with an Apple ID (the server needs APPLE_CLIENT_IDS).
// A button also stays hidden until the server reports that provider as configured.
// The app only receives an ID token; the server verifies it and signs the user in.
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useAuth } from '../context/AuthContext';
import { fetchHealth } from '../api/client';
import { Button, ErrorBox } from './ui';
import { haptic, toast } from './motion';
import { F, useTheme } from '../theme';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_IDS = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || undefined,
};
const googleReady = Boolean(Platform.select({ web: GOOGLE_IDS.webClientId, ios: GOOGLE_IDS.iosClientId, android: GOOGLE_IDS.androidClientId }));

export default function SocialSignIn() {
  const t = useTheme();
  const { socialSignIn } = useAuth();
  const [appleReady, setAppleReady] = useState(false);
  // Only offer a provider the server is set up to verify (GET /api/health → social).
  const [server, setServer] = useState({ google: false, apple: false });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleReady).catch(() => {});
    fetchHealth()
      .then((h) => setServer({ google: !!h.social?.google, apple: !!h.social?.apple }))
      .catch(() => {});
  }, []);

  const finish = async (provider, idToken, name) => {
    setBusy(provider);
    setError('');
    try {
      await socialSignIn(provider, idToken, name);
      haptic.success();
      toast.success("You're in!", { description: 'Your profile and tracker are synced.' });
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  };

  const signInWithApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      // Apple shares the name only the first time, so pass it along.
      const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      await finish('apple', credential.identityToken, name);
    } catch (err) {
      if (err.code !== 'ERR_REQUEST_CANCELED') setError('Apple sign-in failed. Please try again.');
    }
  };

  const showGoogle = googleReady && server.google;
  const showApple = appleReady && server.apple;
  if (!showGoogle && !showApple) return null;
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.divider}>
        <View style={[styles.line, { backgroundColor: t.border }]} />
        <Text style={[styles.or, { color: t.textMuted }]}>or</Text>
        <View style={[styles.line, { backgroundColor: t.border }]} />
      </View>
      {showGoogle && <GoogleButton busy={busy === 'google'} onToken={(token) => finish('google', token)} onError={setError} />}
      {showApple && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={t.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={14}
          style={{ height: 50 }}
          onPress={signInWithApple}
        />
      )}
      <ErrorBox message={error} />
    </View>
  );
}

// Separate component: the Google hook needs the client ID for this platform to exist.
function GoogleButton({ busy, onToken, onError }) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(GOOGLE_IDS);
  useEffect(() => {
    if (response?.type === 'success') {
      const token = response.params?.id_token || response.authentication?.idToken;
      if (token) onToken(token);
      else onError('Google did not return a sign-in token. Please try again.');
    } else if (response?.type === 'error') {
      onError('Google sign-in failed. Please try again.');
    }
  }, [response]);
  return <Button title="Continue with Google" icon="logo-google" variant="outline" loading={busy} disabled={!request} onPress={() => promptAsync()} />;
}

const styles = StyleSheet.create({
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  line: { flex: 1, height: StyleSheet.hairlineWidth * 2 },
  or: { fontSize: 13, fontFamily: F[600] },
});
