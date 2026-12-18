// Password reset in two steps on one screen:
//   1. enter your email → the server emails a 6-digit code (valid 15 minutes)
//   2. enter the code and a new password → signed in, and other devices are signed out
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { AuthScreen, EMAIL_RE, StrengthMeter } from '../components/AuthForm';
import { Button, ErrorBox, TextField } from '../components/ui';
import { haptic, toast } from '../components/motion';
import { F, useTheme } from '../theme';

const RESEND_SECONDS = 60;

export default function ForgotPassword() {
  const t = useTheme();
  const params = useLocalSearchParams();
  const { requestPasswordReset, resetPassword } = useAuth();
  const passwordRef = useRef(null);
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async () => {
    const next = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      haptic.success();
      setStep('code');
      setResendIn(RESEND_SECONDS);
      toast.success('Check your email', { description: 'We sent a 6-digit code if an account exists for that address.' });
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    const next = {};
    if (!/^\d{6}$/.test(code)) next.code = 'Enter the 6-digit code from the email.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await resetPassword(email.trim(), code, password);
      haptic.success();
      toast.success('Password updated', { description: "You're signed in. Other devices have been signed out." });
      // Signing in moves to the app automatically (see app/_layout.js).
    } catch (err) {
      setServerError(err.message);
      setBusy(false);
    }
  };

  if (step === 'email') {
    return (
      <AuthScreen
        title="Reset your password"
        subtitle="Enter the email you signed up with and we'll send you a 6-digit code."
        footer={<BackToLogin t={t} />}
      >
        <TextField
          label="Email"
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={sendCode}
          error={errors.email}
        />
        <ErrorBox message={serverError} />
        <Button title="Send code" icon="paper-plane-outline" loading={busy} onPress={sendCode} style={{ marginTop: 6 }} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Enter your code"
      subtitle={`We sent a 6-digit code to ${email.trim()}. It expires in 15 minutes.`}
      footer={<BackToLogin t={t} />}
    >
      <TextField
        label="Reset code"
        icon="keypad-outline"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        placeholder="123456"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={errors.code}
      />
      <TextField
        label="New password"
        icon="lock-closed-outline"
        inputRef={passwordRef}
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submitReset}
        error={errors.password}
      />
      <StrengthMeter password={password} />
      <ErrorBox message={serverError} />
      <Button title="Update password" icon="checkmark-circle-outline" loading={busy} onPress={submitReset} style={{ marginTop: 6 }} />
      <View style={styles.row}>
        <Pressable onPress={() => setStep('email')} hitSlop={8}>
          <Text style={[styles.link, { color: t.textMuted }]}>Use a different email</Text>
        </Pressable>
        <Pressable onPress={sendCode} disabled={resendIn > 0 || busy} hitSlop={8}>
          <Text style={[styles.link, { color: resendIn > 0 ? t.textMuted : t.text }]}>
            {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.tip, { backgroundColor: t.surfaceAlt }]}>
        <Ionicons name="information-circle-outline" size={16} color={t.textMuted} />
        <Text style={[styles.tipText, { color: t.textMuted }]}>{"Can't find it? Check your spam folder. Codes work once."}</Text>
      </View>
    </AuthScreen>
  );
}

function BackToLogin({ t }) {
  return (
    <Text style={[styles.footer, { color: t.textMuted }]}>
      Remembered it?{' '}
      <Text style={{ color: t.text, fontFamily: F[700] }} onPress={() => router.replace('/login')}>
        Log in
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  footer: { textAlign: 'center', fontSize: 14, fontFamily: F[500], marginTop: 24 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  link: { fontSize: 13.5, fontFamily: F[700] },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12 },
  tipText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontFamily: F[500] },
});
