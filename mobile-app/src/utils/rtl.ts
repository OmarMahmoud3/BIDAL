import { I18nManager, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Configures React Native's I18nManager for Arabic RTL layout.
 * Note: Changing forceRTL takes effect on the next native reload on iOS/Android,
 * so UI components also apply explicit RTL direction/alignment styles for immediate consistency.
 */
export function ensureRTL(): void {
  if (!I18nManager.isRTL) {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }
}

export function isRTLEnabled(): boolean {
  return I18nManager.isRTL;
}

export const rtlContainerStyle: ViewStyle = {
  direction: 'rtl',
};

export const rtlTextStyle: TextStyle = {
  writingDirection: 'rtl',
  textAlign: 'right',
};
