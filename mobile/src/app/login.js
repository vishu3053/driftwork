import { useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import SocialSignIn from '../components/SocialSignIn';
import { AuthScreen, EMAIL_RE } from '../components/AuthForm';
import { Button, ErrorBox, TextField } from '../components/ui';
import { haptic, toast } from '../components/motion';
import { F, useTheme } from '../theme';

export default function Login() {
  const t = useTheme();
  const { login } = useAuth();
  const passwordRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await login(email.trim(), password);
      haptic.success();
      toast.success('Welcome back!', { description: 'Your profile and tracker are synced.' });
      // The protected route guard swaps to the app automatically.
    } catch (err) {
      setServerError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Log in to sync your profile, saved jobs and applications."
      footer={
        <Text style={[styles.footer, { color: t.textMuted }]}>
          New to Driftwork?{' '}
          <Text style={{ color: t.text, fontFamily: F[700] }} onPress={() => router.replace('/signup')}>
            Create an account
          </Text>
        </Text>
      }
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
        placeholder="Your password"
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.password}
      />
      <Text
        style={[styles.forgot, { color: t.text }]}
        onPress={() => router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} })}
        suppressHighlighting
      >
        Forgot password?
      </Text>
      <ErrorBox message={serverError} />
      <Button title="Log in" icon="log-in-outline" loading={busy} onPress={submit} style={{ marginTop: 6 }} />
      <SocialSignIn />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  footer: { textAlign: 'center', fontSize: 14, fontFamily: F[500], marginTop: 24 },
  forgot: { alignSelf: 'flex-end', fontSize: 13.5, fontFamily: F[700], marginTop: -6 },
});
