// Change the account email: confirm the password, then enter the code sent to the new address.
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { AuthScreen, EMAIL_RE } from '../../components/AuthForm';
import { Button, ErrorBox, TextField } from '../../components/ui';
import { haptic, toast } from '../../components/motion';
import { F, useTheme } from '../../theme';

export default function ChangeEmail() {
  const t = useTheme();
  const { user, requestEmailChange, confirmEmailChange } = useAuth();
  const hasPassword = user?.hasPassword !== false;
  const [step, setStep] = useState('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    if (!EMAIL_RE.test(email.trim())) return setError('Enter a valid email address.');
    if (hasPassword && !password) return setError('Enter your password to confirm it is you.');
    setBusy(true);
    setError('');
    try {
      await requestEmailChange(email.trim(), password);
      setStep('code');
      toast('Check your new inbox', { description: `We sent a 6-digit code to ${email.trim()}.` });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    setError('');
    try {
      const updated = await confirmEmailChange(code);
      haptic.success();
      toast.success('Email updated', { description: email.trim() });
      router.back();
      return updated;
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (step === 'code') {
    return (
      <AuthScreen title="Confirm your new email" subtitle={`Enter the code we sent to ${email.trim()}. Your email changes once it's confirmed.`}>
        <TextField
          label="Code"
          icon="keypad-outline"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          placeholder="123456"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          returnKeyType="go"
          onSubmitEditing={confirm}
        />
        <ErrorBox message={error} />
        <Button title="Confirm new email" icon="checkmark-circle-outline" loading={busy} onPress={confirm} style={{ marginTop: 6 }} />
        <Pressable onPress={() => setStep('form')} hitSlop={8} style={{ alignSelf: 'center', marginTop: 8 }}>
          <Text style={[styles.link, { color: t.textMuted }]}>Use a different email</Text>
        </Pressable>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Change email" subtitle={`Your email is ${user?.email}. We'll send a code to the new address to confirm it.`}>
      <TextField
        label="New email"
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType={hasPassword ? 'next' : 'send'}
        onSubmitEditing={hasPassword ? undefined : sendCode}
      />
      {hasPassword && (
        <TextField
          label="Password"
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          secure
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="send"
          onSubmitEditing={sendCode}
        />
      )}
      <ErrorBox message={error} />
      <Button title="Send code" icon="paper-plane-outline" loading={busy} onPress={sendCode} style={{ marginTop: 6 }} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({ link: { fontSize: 13.5, fontFamily: F[700] } });
