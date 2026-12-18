// Change the password (or set one, for accounts created with Google or Apple).
import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { AuthScreen, StrengthMeter } from '../../components/AuthForm';
import { Button, ErrorBox, TextField } from '../../components/ui';
import { haptic, toast } from '../../components/motion';

export default function ChangePassword() {
  const { user, changePassword } = useAuth();
  const hasPassword = user?.hasPassword !== false;
  const nextRef = useRef(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e = {};
    if (hasPassword && !current) e.current = 'Enter your current password.';
    if (next.length < 8) e.next = 'Use at least 8 characters.';
    else if (next === current) e.next = 'Choose a password you are not using now.';
    setErrors(e);
    setError('');
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await changePassword(current, next);
      haptic.success();
      toast.success(hasPassword ? 'Password changed' : 'Password set', { description: 'Other devices have been signed out.' });
      router.back();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title={hasPassword ? 'Change password' : 'Set a password'}
      subtitle={hasPassword ? 'For your security, other devices will be signed out.' : 'Add a password so you can also log in with your email.'}
    >
      {hasPassword && (
        <TextField
          label="Current password"
          icon="lock-closed-outline"
          value={current}
          onChangeText={setCurrent}
          secure
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="next"
          onSubmitEditing={() => nextRef.current?.focus()}
          error={errors.current}
        />
      )}
      <TextField
        label="New password"
        icon="key-outline"
        inputRef={nextRef}
        value={next}
        onChangeText={setNext}
        placeholder="At least 8 characters"
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.next}
      />
      <StrengthMeter password={next} />
      <ErrorBox message={error} />
      <Button title={hasPassword ? 'Change password' : 'Set password'} icon="checkmark-circle-outline" loading={busy} onPress={submit} style={{ marginTop: 6 }} />
    </AuthScreen>
  );
}
