import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { AppText } from './AppText';

export type BadgeTone =
  | 'neutral'
  | 'primary'
  | 'exchange'
  | 'sale'
  | 'free'
  | 'gift'
  | 'success'
  | 'warning'
  | 'error';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}

const toneMap: Record<BadgeTone, { bg: ColorToken; text: ColorToken }> = {
  neutral: { bg: 'surfaceMuted', text: 'textSecondary' },
  primary: { bg: 'primarySoft', text: 'primary' },
  exchange: { bg: 'modeExchangeSoft', text: 'modeExchange' },
  sale: { bg: 'modeSaleSoft', text: 'modeSale' },
  free: { bg: 'modeGiftSoft', text: 'modeGift' },
  gift: { bg: 'modeGiftSoft', text: 'modeGift' },
  success: { bg: 'successSoft', text: 'success' },
  warning: { bg: 'warningSoft', text: 'warning' },
  error: { bg: 'errorSoft', text: 'error' },
};

export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const { colors, radii, spacing } = useTheme();
  const mapped = toneMap[tone];

  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: colors[mapped.bg],
          borderRadius: radii.full,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
        },
        style,
      ]}
    >
      <AppText variant="caption" color={mapped.text} style={styles.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
  },
  text: {
    fontWeight: '600',
  },
});
