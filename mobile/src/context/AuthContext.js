// Session state: onboarding seen?, signed in / guest / signed out, and the user.
// The session token is kept in the device keychain (expo-secure-store) on iOS
// and Android. Browsers have no keychain, so on web it falls back to storage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { auth, setAuthToken } from '../api/client';

const SESSION_KEY = 'dw.session';
const FLAGS_KEY = 'dw.flags';

const secure = {
  get: (k) => (Platform.OS === 'web' ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k)),
  set: (k, v) => (Platform.OS === 'web' ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: (k) => (Platform.OS === 'web' ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  // appLock: ask for Face ID / fingerprint when the app opens (signed-in users).
  const [flags, setFlags] = useState({ onboarded: false, guest: false, appLock: false });

  const saveFlags = useCallback((next) => {
    setFlags((f) => {
      const merged = { ...f, ...next };
      AsyncStorage.setItem(FLAGS_KEY, JSON.stringify(merged)).catch(() => {});
      return merged;
    });
  }, []);

  const clearSession = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await secure.del(SESSION_KEY).catch(() => {});
  }, []);

  // Restore the session on launch.
  useEffect(() => {
    (async () => {
      try {
        const [rawFlags, rawSession] = await Promise.all([AsyncStorage.getItem(FLAGS_KEY), secure.get(SESSION_KEY)]);
        if (rawFlags) setFlags((f) => ({ ...f, ...JSON.parse(rawFlags) }));
        if (rawSession) {
          const session = JSON.parse(rawSession);
          setAuthToken(session.token);
          setUser(session.user);
          // Check the token is still valid; keep the session if we're just offline.
          auth
            .me()
            .then((fresh) => setUser(fresh))
            .catch((err) => err.status === 401 && clearSession());
        }
      } catch {
        // corrupt storage: start fresh
      } finally {
        setLoading(false);
      }
    })();
  }, [clearSession]);

  const startSession = useCallback(
    async ({ token, user: u }) => {
      setAuthToken(token);
      await secure.set(SESSION_KEY, JSON.stringify({ token, user: u }));
      setUser(u);
      saveFlags({ onboarded: true, guest: false });
    },
    [saveFlags],
  );

  // Keep the stored copy of the user current (e.g. after verifying or changing the email).
  const updateUser = useCallback(async (u) => {
    setUser(u);
    const raw = await secure.get(SESSION_KEY).catch(() => null);
    if (raw) await secure.set(SESSION_KEY, JSON.stringify({ ...JSON.parse(raw), user: u })).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({
      loading,
      user,
      signedIn: Boolean(user),
      guest: flags.guest && !user,
      onboarded: flags.onboarded,
      // Can use the main app: signed in, or browsing as a guest.
      entered: Boolean(user) || flags.guest,
      finishOnboarding: () => saveFlags({ onboarded: true }),
      continueAsGuest: () => saveFlags({ onboarded: true, guest: true }),
      login: async (email, password) => startSession(await auth.login(email, password)),
      signup: async (name, email, password) => startSession(await auth.signup(name, email, password)),
      requestPasswordReset: (email) => auth.forgotPassword(email),
      resetPassword: async (email, code, password) => startSession(await auth.resetPassword(email, code, password)),
      socialSignIn: async (provider, idToken, name) => startSession(await auth.social(provider, idToken, name)),
      resendVerification: () => auth.resendVerification(),
      verifyEmail: async (code) => updateUser(await auth.verifyEmail(code)),
      // A password change signs out other devices and gives this one a fresh session.
      changePassword: async (current, next) => startSession(await auth.changePassword(current, next)),
      requestEmailChange: (newEmail, password) => auth.requestEmailChange(newEmail, password),
      confirmEmailChange: async (code) => updateUser(await auth.confirmEmailChange(code)),
      appLock: Boolean(flags.appLock && user),
      setAppLock: (on) => saveFlags({ appLock: on }),
      logout: async () => {
        await clearSession();
        saveFlags({ guest: false, appLock: false });
      },
      deleteAccount: async () => {
        await auth.deleteAccount();
        await clearSession();
        saveFlags({ guest: false, appLock: false });
      },
    }),
    [loading, user, flags, saveFlags, startSession, clearSession, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
