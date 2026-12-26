export const colors = {
  // Stitch BIDAL Brand Palette (bidal_2.md)
  primary: '#005454',
  primaryLight: '#0D6E6E',
  primaryDark: '#095252',
  primarySoft: '#E6F4F4',

  secondary: '#515F74',
  secondarySoft: '#EBF1FF',

  accent: '#E07A22',
  accentLight: '#F59E0B',
  accentDark: '#954A00',
  accentSoft: '#FFEDE4',

  // Neutrals & Tonal Surfaces
  background: '#F7FAF9',
  surface: '#FFFFFF',
  surfaceLow: '#F1F4F3',
  surfaceMuted: '#EBEEEE',
  surfaceVariant: '#DAE5E4',
  border: '#E6E9E8',
  borderStrong: '#BEC9C8',
  divider: '#E6E9E8',

  // Typography (WCAG 2.2 AA on light surfaces)
  textPrimary: '#181C1C',
  textSecondary: '#3E4948',
  textMuted: '#6E7979',
  textInverse: '#FFFFFF',

  // Semantic feedback
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  error: '#BA1A1A',
  errorSoft: '#FFDAD6',
  info: '#0284C7',
  infoSoft: '#E0F2FE',

  // Marketplace listing modes (Exchange / Sale / Gift)
  modeExchange: '#0D6E6E',
  modeExchangeSoft: '#E6F4F4',
  modeSale: '#954A00',
  modeSaleSoft: '#FFEDE4',
  modeGift: '#15803D',
  modeGiftSoft: '#DCFCE7',
} as const;

export type ColorToken = keyof typeof colors;
