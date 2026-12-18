// Confirm the account's email with the 6-digit code sent at signup.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { AuthScreen } from '../../components/AuthForm';
import { Button, ErrorBox, TextField } from '../../components/ui';
import { haptic, toast } from '../../components/motion';
import { F, useTheme } from '../../theme';

export default function VerifyEmail() {
  const t = useTheme();
  const { user, verifyEmail, resendVerification } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (user?.emailVerified) router.back();
  }, [user?.emailVerified]);

  const submit = async () => {
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    setError('');
    try {
      await verifyEmail(code);
      haptic.success();
      toast.success('Email verified', { description: user.email });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError('');
    try {
      const res = await resendVerification();
      setResendIn(60);
      toast('Code sent', { description: res.message });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AuthScreen title="Verify your email" subtitle={`Enter the 6-digit code we sent to ${user?.email}. It confirms the address is yours, so you can always reset your password.`}>
      <TextField
        label="Verification code"
        icon="keypad-outline"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        placeholder="123456"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <ErrorBox message={error} />
      <Button title="Verify email" icon="shield-checkmark-outline" loading={busy} onPress={submit} style={{ marginTop: 6 }} />
      <Pressable onPress={resend} disabled={resendIn > 0} hitSlop={8} style={{ alignSelf: 'center', marginTop: 8 }}>
        <Text style={[styles.link, { color: resendIn > 0 ? t.textMuted : t.text }]}>
          {resendIn > 0 ? `Send a new code in ${resendIn}s` : "Didn't get it? Send a new code"}
        </Text>
      </Pressable>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({ link: { fontSize: 13.5, fontFamily: F[700] } });
