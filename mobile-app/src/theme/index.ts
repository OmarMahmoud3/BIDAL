import { colors } from './colors';
import { layout, radii, shadows, spacing } from './spacing';
import { typography } from './typography';

export const theme = {
  colors,
  typography,
  spacing,
  radii,
  layout,
  shadows,
} as const;

export type AppTheme = typeof theme;

export { colors } from './colors';
export type { ColorToken } from './colors';
export { layout, radii, shadows, spacing } from './spacing';
export type { RadiusToken, SpacingToken } from './spacing';
export { typography } from './typography';
export type { TypographyVariant } from './typography';
export { ThemeProvider, useTheme } from './ThemeProvider';
