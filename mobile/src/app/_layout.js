import { useEffect, useRef, useState } from 'react';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AppProvider } from '../context/AppContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ToastProvider } from '../components/rx/molecules/Toast';
import AnimatedSplash from '../components/AnimatedSplash';
import AppLock from '../components/AppLock';
import Notifications from '../components/Notifications';
import { ThemeProvider, useTheme, F } from '../theme';

// Keep the native splash up until fonts and the saved session are loaded.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  return (
    <ThemeProvider>
      <AuthProvider>
        <Root fontsReady={fontsLoaded || !!fontError} />
      </AuthProvider>
    </ThemeProvider>
  );
}

function Root({ fontsReady }) {
  const t = useTheme();
  const { loading, onboarded, entered, signedIn } = useAuth();
  const ready = fontsReady && !loading;
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // Entering the signed-out state (after onboarding, sign-out or account deletion): land on Welcome.
  // The route guards alone would pick whichever auth screen comes first.
  // Becoming signed in or a guest: go to the app (Welcome stays reachable for guests, so nothing else moves them).
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  });
  const wasEntered = useRef(null); // null until the saved session has loaded, so cold starts keep deep links
  useEffect(() => {
    if (!ready) return;
    // On a cold start, keep a deep link or web refresh on an auth screen instead of forcing Welcome.
    const onAuthScreen = wasEntered.current === null && ['/login', '/signup', '/forgot-password'].includes(pathnameRef.current);
    if (onboarded && !entered && !onAuthScreen) setTimeout(() => router.replace('/welcome'), 0);
    else if (entered && wasEntered.current === false) setTimeout(() => router.replace('/'), 0);
    wasEntered.current = entered;
  }, [ready, onboarded, entered]);

  if (!ready) return null;

  return (
    // ToastProvider (Reacticx) also sets up GestureHandlerRootView + SafeAreaProvider.
    <ToastProvider position="top" theme={t.dark ? 'dark' : 'light'} duration={2600} visibleToasts={3}>
      <AppProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: t.background },
            headerTintColor: t.text,
            headerTitleStyle: { fontFamily: F[700] },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: t.background },
            animation: 'slide_from_right',
          }}
        >
          {/* First launch: onboarding slides. */}
          <Stack.Protected guard={!onboarded}>
            <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
          </Stack.Protected>

          {/* Auth screens: shown when signed out; guests can still open them to create an account. */}
          <Stack.Protected guard={onboarded && !signedIn}>
            <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="login" options={{ title: '', headerBackTitle: 'Back' }} />
            <Stack.Screen name="signup" options={{ title: '', headerBackTitle: 'Back' }} />
            <Stack.Screen name="forgot-password" options={{ title: '', headerBackTitle: 'Back' }} />
          </Stack.Protected>

          {/* The app itself: signed in, or browsing as a guest. */}
          <Stack.Protected guard={entered}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="job/[id]" options={{ title: 'Job details', headerBackTitle: 'Back' }} />
            <Stack.Screen name="settings" options={{ title: 'Settings', headerBackTitle: 'Back' }} />
            <Stack.Screen name="company/[name]" options={{ title: 'Company', headerBackTitle: 'Back' }} />
            <Stack.Screen name="searches" options={{ title: 'Saved searches', headerBackTitle: 'Back' }} />
            <Stack.Screen name="hidden-jobs" options={{ title: 'Hidden jobs', headerBackTitle: 'Back' }} />
          </Stack.Protected>

          {/* Account security: signed-in users only. */}
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="account/verify-email" options={{ title: '', headerBackTitle: 'Back' }} />
            <Stack.Screen name="account/password" options={{ title: '', headerBackTitle: 'Back' }} />
            <Stack.Screen name="account/email" options={{ title: '', headerBackTitle: 'Back' }} />
          </Stack.Protected>
        </Stack>
        <Notifications />
        <AppLock />
        {!introDone && <AnimatedSplash onDone={() => setIntroDone(true)} />}
      </AppProvider>
    </ToastProvider>
  );
}
