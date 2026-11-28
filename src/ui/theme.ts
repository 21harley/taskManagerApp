import { useColorScheme } from 'react-native';

const light = {
  bg: '#F6F7F9',
  card: '#FFFFFF',
  text: '#111827',
  muted: '#6B7280',
  border: '#E5E7EB',
  primary: '#2563EB',
  primaryText: '#FFFFFF',
  success: '#059669',
  danger: '#DC2626',
  warning: '#D97706',
  chip: '#EEF2FF',
};

const dark: typeof light = {
  bg: '#0B0F17',
  card: '#151B26',
  text: '#F3F4F6',
  muted: '#9CA3AF',
  border: '#273041',
  primary: '#60A5FA',
  primaryText: '#0B0F17',
  success: '#34D399',
  danger: '#F87171',
  warning: '#FBBF24',
  chip: '#1E293B',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 8, md: 12, lg: 16 };
