// Shared layout and validation for the login and signup screens.
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { F, useTheme } from '../theme';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 0–4 score with a label, for the signup strength meter. */
export function passwordStrength(pw = '') {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  return { score, label: ['Too short', 'Weak', 'Okay', 'Strong', 'Very strong'][score] };
}

export function AuthScreen({ title, subtitle, children, footer }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View entering={FadeInDown.springify().damping(16)}>
          <Text style={[styles.title, { color: t.text }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: t.textMuted }]}>{subtitle}</Text>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(90).springify().damping(16)} style={styles.form}>
          {children}
        </Animated.View>
        <View style={{ flex: 1 }} />
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function StrengthMeter({ password }) {
  const t = useTheme();
  const { score, label } = passwordStrength(password);
  const colors = [t.danger, t.danger, t.warning, t.success, t.success];
  if (!password) return null;
  return (
    <View style={styles.meterRow}>
      <View style={styles.meter}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.meterBar, { backgroundColor: i < score ? colors[score] : t.surfaceAlt }]} />
        ))}
      </View>
      <Text style={[styles.meterLabel, { color: colors[score] }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 8 },
  title: { fontSize: 32, lineHeight: 38, fontFamily: F[800], letterSpacing: -0.9 },
  subtitle: { fontSize: 15, lineHeight: 22, marginTop: 8, fontFamily: F[500] },
  form: { gap: 16, marginTop: 28 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -6 },
  meter: { flexDirection: 'row', gap: 5, flex: 1 },
  meterBar: { flex: 1, height: 5, borderRadius: 3 },
  meterLabel: { fontSize: 12, fontFamily: F[700], minWidth: 70, textAlign: 'right' },
});
