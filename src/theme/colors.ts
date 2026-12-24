export const colors = {
  // Brand palette — Academic Deep Teal + Warm Egyptian Amber
  primary: '#0F4C5C',
  primaryLight: '#1B6B7F',
  primaryDark: '#0A3540',
  primarySoft: '#E6F2F5',

  accent: '#D97706',
  accentLight: '#F59E0B',
  accentSoft: '#FEF3C7',

  // Neutrals & Surfaces
  background: '#F7F8FA',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF2F5',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  divider: '#E5E7EB',

  // Typography (WCAG AA compliant on light surfaces)
  textPrimary: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  textInverse: '#FFFFFF',

  // Semantic feedback
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  error: '#B91C1C',
  errorSoft: '#FEE2E2',
  info: '#1D4ED8',
  infoSoft: '#DBEAFE',

  // Marketplace listing modes (exchange / sale / gift)
  modeExchange: '#0F4C5C',
  modeExchangeSoft: '#E6F2F5',
  modeSale: '#B45309',
  modeSaleSoft: '#FEF3C7',
  modeGift: '#15803D',
  modeGiftSoft: '#DCFCE7',
} as const;

export type ColorToken = keyof typeof colors;
