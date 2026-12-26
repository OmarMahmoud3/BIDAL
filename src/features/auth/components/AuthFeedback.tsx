import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components';
import { createSubtleFadeIn } from '@/shared/animations';
import { useTheme, type ColorToken } from '@/theme';

export type AuthFeedbackTone = 'error' | 'success' | 'info' | 'warning';

export interface AuthFeedbackProps {
  tone: AuthFeedbackTone;
  message: string;
}

const toneColors: Record<
  AuthFeedbackTone,
  { bg: ColorToken; border: ColorToken; text: ColorToken }
> = {
  error: { bg: 'errorSoft', border: 'error', text: 'error' },
  success: { bg: 'successSoft', border: 'success', text: 'success' },
  info: { bg: 'infoSoft', border: 'info', text: 'info' },
  warning: { bg: 'warningSoft', border: 'warning', text: 'warning' },
};

export function AuthFeedback({ tone, message }: AuthFeedbackProps) {
  const { colors, radii, spacing } = useTheme();
  const palette = toneColors[tone];

  return (
    <Animated.View
      entering={createSubtleFadeIn()}
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      style={[
        styles.container,
        {
          backgroundColor: colors[palette.bg],
          borderColor: colors[palette.border],
          borderRadius: radii.md,
          padding: spacing.md,
        },
      ]}
    >
      <AppText variant="bodySmall" color={palette.text}>
        {message}
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    direction: 'rtl',
    width: '100%',
  },
});
