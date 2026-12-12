import { Platform } from 'react-native';

export const atlasColors = {
  ocean: '#031722',
  navy: '#071F2C',
  teal: '#124653',
  emerald: '#22C55E',
  lime: '#D4FA75',
  primaryText: '#F5F8FA',
  secondaryText: '#B8CBD3',
} as const;

export const atlasBackgroundGradients = {
  dark: ['rgba(3,23,34,0.22)', 'rgba(3,23,34,0.46)', 'rgba(3,23,34,0.86)'],
  light: ['rgba(234,244,247,0.68)', 'rgba(234,244,247,0.74)', 'rgba(234,244,247,0.92)'],
} as const;

export const colorSchemes = {
  dark: {
    ocean: atlasColors.ocean,
    background: 'rgba(3,23,34,0.48)',
    surface: 'rgba(7,31,44,0.9)',
    elevated: 'rgba(18,70,83,0.84)',
    accent: atlasColors.emerald,
    accentSoft: 'rgba(212,250,117,0.12)',
    highlight: atlasColors.lime,
    onAccent: '#FFFFFF',
    text: atlasColors.primaryText,
    secondary: atlasColors.secondaryText,
    muted: '#8AA4AE',
    border: 'rgba(184,203,211,0.24)',
    success: '#67D6A0',
    warning: '#F2C66D',
    error: '#FF7D7D',
    offline: '#F2C66D',
  },
  light: {
    ocean: '#DCECF0',
    background: 'rgba(234,244,247,0.58)',
    surface: 'rgba(250,253,254,0.93)',
    elevated: 'rgba(217,236,240,0.9)',
    accent: '#176B45',
    accentSoft: 'rgba(34,197,94,0.14)',
    highlight: '#D4FA75',
    onAccent: '#FFFFFF',
    text: '#102B37',
    secondary: '#385B68',
    muted: '#577781',
    border: 'rgba(16,43,55,0.2)',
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

