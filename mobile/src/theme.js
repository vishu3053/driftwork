import { useColorScheme } from 'react-native';

export const brand = {
  indigo: '#4F46E5',
  teal: '#14B8A6',
  gradient: ['#4F46E5', '#14B8A6'],
};

const light = {
  dark: false,
  background: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F7',
  border: '#E3E6EF',
  text: '#0F172A',
  textMuted: '#64748B',
  primary: brand.indigo,
  primarySoft: '#EEF2FF',
  accent: brand.teal,
  accentSoft: '#E6FAF7',
  danger: '#E11D48',
  warning: '#D97706',
  success: '#059669',
};

const dark = {
  dark: true,
  background: '#0B1020',
  surface: '#141A2E',
  surfaceAlt: '#1C2340',
  border: '#262E4D',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  primary: '#818CF8',
  primarySoft: '#1E2250',
  accent: '#2DD4BF',
  accentSoft: '#0F2E2C',
  danger: '#FB7185',
  warning: '#FBBF24',
  success: '#34D399',
};

export function useTheme() {
  return useColorScheme() === 'dark' ? dark : light;
}

export const radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
