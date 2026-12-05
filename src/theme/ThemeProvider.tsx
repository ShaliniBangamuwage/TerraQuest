import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import { useAppSelector } from '../app/hooks';
import { colorSchemes, radii, spacing, typography, type ColorScheme } from './tokens';

const ThemeContext = createContext<{
  colors: (typeof colorSchemes)[ColorScheme];
  isDark: boolean;
  radii: typeof radii;
  spacing: typeof spacing;
  typography: typeof typography;
} | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const preference = useAppSelector(state => state.preferences.theme);
  const systemScheme = useColorScheme();
  const isDark = preference === 'system' ? systemScheme === 'dark' : preference === 'dark';
  const colors = colorSchemes[isDark ? 'dark' : 'light'];
  const value = useMemo(
    () => ({ colors, isDark, radii, spacing, typography }),
    [colors, isDark],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return theme;
}
