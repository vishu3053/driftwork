// App lock: when it's on, the app asks for Face ID / Touch ID / fingerprint (or the device passcode)
// when it opens and when it comes back after more than a minute in the background.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { Button, Logo } from './ui';
import { F, useTheme } from '../theme';

const RELOCK_AFTER_MS = 60 * 1000;

/** Whether this device can use app lock, and what to call it. */
export async function biometricSupport() {
  if (Platform.OS === 'web') return { available: false, label: 'Biometric unlock' };
  const [hardware, enrolled, types] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]).catch(() => [false, false, []]);
  const T = LocalAuthentication.AuthenticationType;
  const label = types.includes(T.FACIAL_RECOGNITION)
    ? Platform.OS === 'ios' ? 'Face ID' : 'Face unlock'
    : types.includes(T.FINGERPRINT) ? Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint' : 'Biometric unlock';
  return { available: hardware && enrolled, hardware, enrolled, label };
}

export const authenticate = (reason = 'Unlock Driftwork') =>
  LocalAuthentication.authenticateAsync({ promptMessage: reason, fallbackLabel: 'Use passcode' }).then((r) => r.success);

export default function AppLock() {
  const t = useTheme();
  const { appLock, logout } = useAuth();
  const [locked, setLocked] = useState(appLock);
  const [label, setLabel] = useState('Face ID');
  const backgroundedAt = useRef(null);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      if (await authenticate()) setLocked(false);
    } finally {
      prompting.current = false;
    }
  }, []);

  useEffect(() => {
    biometricSupport().then((s) => setLabel(s.label));
  }, []);

  // Lock on launch (when turned on) and after a minute in the background.
  useEffect(() => {
    if (!appLock) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundedAt.current = Date.now();
      if (state === 'active' && backgroundedAt.current && Date.now() - backgroundedAt.current > RELOCK_AFTER_MS) setLocked(true);
      if (state === 'active') backgroundedAt.current = null;
    });
    return () => sub.remove();
  }, [appLock]);

  useEffect(() => {
    if (locked && appLock) unlock();
  }, [locked, appLock, unlock]);

  if (!locked || !appLock || Platform.OS === 'web') return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: t.background }]}>
      <Logo size={72} />
      <Text style={[styles.title, { color: t.text }]}>Driftwork is locked</Text>
      <Text style={[styles.sub, { color: t.textMuted }]}>Unlock with {label} to continue.</Text>
      <Button title={`Unlock with ${label}`} icon={label.includes('Face') ? 'scan-outline' : 'finger-print-outline'} onPress={unlock} style={{ alignSelf: 'stretch', marginTop: 12 }} />
      <Button title="Sign out instead" variant="ghost" onPress={logout} style={{ alignSelf: 'stretch' }} />
      <View style={styles.note}>
        <Ionicons name="lock-closed" size={13} color={t.textMuted} />
        <Text style={[styles.noteText, { color: t.textMuted }]}>Turn this off in Settings › Security.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 1000, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  title: { fontSize: 22, fontFamily: F[800], marginTop: 16 },
  sub: { fontSize: 15, fontFamily: F[500], textAlign: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18 },
  noteText: { fontSize: 12.5, fontFamily: F[500] },
});
