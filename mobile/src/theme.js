// Driftwork design system: "Midnight Lime".
// Near-black ink, an electric lime highlight and a soft lavender accent, with
// big rounded cards and a bold display font, after current Dribbble mobile trends.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const brand = {
  ink: '#0A0A0B',
  lime: '#C8F560',
  lavender: '#B9A8FF',
  gradient: ['#C8F560', '#B9A8FF'], // AI / highlight gradient
};

const light = {
  dark: false,
  background: '#F3F3EF',
  surface: '#FFFFFF',
  surfaceAlt: '#ECECE6',
  border: '#E2E2DA',
  text: '#0A0A0B',
  textMuted: '#6E6F78',
  primary: '#0A0A0B', // buttons, active states
  onPrimary: '#C8F560',
  primarySoft: '#ECECE6',
  accent: '#7B61FF', // lavender, darker for contrast on white
  onAccent: '#FFFFFF',
  accentSoft: '#EFEBFF',
  highlight: brand.lime, // lime cards / pills
  onHighlight: brand.ink,
  danger: '#E5484D',
  warning: '#D9822B',
  success: '#2E9E5B',
  tabBar: '#0A0A0B',
  tabActive: brand.lime,
  tabInactive: '#8E8F99',
};

const dark = {
  dark: true,
  background: '#0A0A0B',
  surface: '#141519',
  surfaceAlt: '#1D1E24',
  border: '#26272E',
  text: '#F4F4F6',
  textMuted: '#8E8F99',
  primary: brand.lime,
  onPrimary: brand.ink,
  primarySoft: '#1E2410',
  accent: brand.lavender,
  onAccent: brand.ink,
  accentSoft: '#221E33',
  highlight: brand.lime,
  onHighlight: brand.ink,
  danger: '#FF6B6B',
  warning: '#FFC94D',
  success: '#5EE6A0',
  tabBar: '#1D1E24',
  tabActive: brand.lime,
  tabInactive: '#8E8F99',
};

// Plus Jakarta Sans, loaded in the root layout. Use F[weight] instead of fontWeight
// so the right font file is picked on every platform.
export const F = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
};

export const radius = { sm: 10, md: 14, lg: 22, xl: 28, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

const ThemeContext = createContext(null);
const PREF_KEY = 'dw.themePref';

/** Lets the user pick System / Light / Dark; the choice is saved on the device. */
export function ThemeProvider({ children }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState('system');
  useEffect(() => {
    AsyncStorage.getItem(PREF_KEY).then((v) => v && setPrefState(v)).catch(() => {});
  }, []);
  const value = useMemo(() => {
    const mode = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;
    return {
      theme: mode === 'dark' ? dark : light,
      pref,
      setPref: (p) => {
        setPrefState(p);
        AsyncStorage.setItem(PREF_KEY, p).catch(() => {});
      },
    };
  }, [pref, system]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  const system = useColorScheme();
  if (ctx) return ctx.theme;
  return system === 'light' ? light : dark;
}

export function useThemePref() {
  return useContext(ThemeContext) ?? { pref: 'system', setPref: () => {} };
}
