import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from '../context/AppContext';
import { ToastProvider } from '../components/rx/molecules/Toast';
import { useTheme } from '../theme';

export default function RootLayout() {
  const t = useTheme();
  return (
    // ToastProvider (Reacticx) also sets up GestureHandlerRootView + SafeAreaProvider.
    <ToastProvider position="top" theme={t.dark ? 'dark' : 'light'} duration={2600} visibleToasts={3}>
      <AppProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: t.surface },
            headerTintColor: t.text,
            headerTitleStyle: { fontWeight: '700' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: t.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="job/[id]" options={{ title: 'Job details', headerBackTitle: 'Back' }} />
        </Stack>
      </AppProvider>
    </ToastProvider>
  );
}
