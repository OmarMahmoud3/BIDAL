import React, { createContext, useContext } from 'react';

import { colors } from './colors';
import { layout, radii, shadows, spacing } from './spacing';
import { typography } from './typography';

const defaultTheme = {
  colors,
  typography,
  spacing,
  radii,
  layout,
  shadows,
} as const;

export type ThemeValue = typeof defaultTheme;

const ThemeContext = createContext<ThemeValue>(defaultTheme);

interface ThemeProviderProps {
  children: React.ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <ThemeContext.Provider value={defaultTheme}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}
