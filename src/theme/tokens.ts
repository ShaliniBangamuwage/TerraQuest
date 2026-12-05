import { Platform } from 'react-native';

export const colorSchemes = {
  dark: {
    background: '#090D0B',
    surface: '#101713',
    elevated: '#1A2420',
    accent: '#D4FA75',
    accentSoft: '#25382C',
    onAccent: '#101610',
    text: '#F5F3EB',
    secondary: '#A3B5A5',
    muted: '#77867D',
    border: '#2A3930',
    success: '#67D6A0',
    warning: '#F2C66D',
    error: '#FF7D7D',
    offline: '#F2C66D',
  },
  light: {
    background: '#F6F5EF',
    surface: '#FFFFFF',
    elevated: '#EAEFE7',
    accent: '#214D38',
    accentSoft: '#C9F36A',
    onAccent: '#FFFFFF',
    text: '#14251C',
    secondary: '#53685B',
    muted: '#748579',
    border: '#DCE4D9',
    success: '#2E7D32',
    warning: '#94620B',
    error: '#B3261E',
    offline: '#94620B',
  },
} as const;

export const spacing = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
  48: 48,
  64: 64,
} as const;

export const radii = {
  8: 8,
  12: 14,
  14: 14,
  16: 14,
  20: 20,
  24: 24,
  28: 28,
  pill: 999,
} as const;

export const typography = {
  heading: Platform.select({ web: 'Space Grotesk', ios: 'Avenir Next', default: 'sans-serif' }) ?? 'sans-serif',
  body: Platform.select({ web: 'Manrope', ios: 'Avenir Next', default: 'sans-serif' }) ?? 'sans-serif',
  mono: Platform.select({ web: 'IBM Plex Mono', ios: 'Menlo', default: 'monospace' }) ?? 'monospace',
} as const;

export type ColorScheme = keyof typeof colorSchemes;

export const breakpoints = {
  tablet: 768,
  desktop: 1200,
} as const;

export function getLayout(width: number) {
  return {
    isTablet: width >= breakpoints.tablet,
    isDesktop: width >= breakpoints.desktop,
    columns: width >= breakpoints.desktop ? 4 : width >= breakpoints.tablet ? 3 : 2,
    contentMaxWidth: width >= breakpoints.desktop ? 1360 : width >= breakpoints.tablet ? 1120 : 680,
    gutter: width >= breakpoints.desktop ? 40 : width >= breakpoints.tablet ? 32 : 20,
  };
}

