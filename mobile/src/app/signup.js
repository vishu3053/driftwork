import { useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import SocialSignIn from '../components/SocialSignIn';
import { AuthScreen, EMAIL_RE, StrengthMeter } from '../components/AuthForm';
import { Button, ErrorBox, TextField } from '../components/ui';
import { haptic, toast } from '../components/motion';
import { F, useTheme } from '../theme';

export default function Signup() {
  const t = useTheme();
  const { signup } = useAuth();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await signup(name.trim(), email.trim(), password);
      haptic.success();
      toast.success(`Welcome, ${name.trim().split(' ')[0]}!`, { description: 'We emailed you a code to verify your address.' });
    } catch (err) {
      setServerError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title="Create your account"
      subtitle="Free, and it takes a few seconds. Jobs you saved as a guest come with you."
      footer={
        <Text style={[styles.footer, { color: t.textMuted }]}>
          Already have an account?{' '}
          <Text style={{ color: t.text, fontFamily: F[700] }} onPress={() => router.replace('/login')}>
            Log in
          </Text>
        </Text>
      }
    >
      <TextField
        label="Full name"
        icon="person-outline"
        value={name}
        onChangeText={setName}
        placeholder="Alex Rivera"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        error={errors.name}
      />
      <TextField
        label="Email"
        icon="mail-outline"
        inputRef={emailRef}
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={errors.email}
      />
      <TextField
        label="Password"
        icon="lock-closed-outline"
        inputRef={passwordRef}
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.password}
      />
      <StrengthMeter password={password} />
      <ErrorBox message={serverError} />
      <Button title="Create account" icon="arrow-forward" loading={busy} onPress={submit} style={{ marginTop: 6 }} />
      <SocialSignIn />
      <Text style={[styles.legal, { color: t.textMuted }]}>
        Your password is stored as a salted hash on the Driftwork server and never in plain text.
      </Text>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  footer: { textAlign: 'center', fontSize: 14, fontFamily: F[500], marginTop: 24 },
  legal: { fontSize: 12, lineHeight: 17, textAlign: 'center', fontFamily: F[500] },
});
