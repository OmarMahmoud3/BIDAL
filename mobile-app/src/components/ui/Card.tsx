import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { useTheme, type SpacingToken } from '@/theme';

export interface CardProps extends ViewProps {
  padding?: SpacingToken;
  elevated?: boolean;
}

export function Card({
  padding = 'lg',
  elevated = true,
  style,
  children,
  ...rest
}: CardProps) {
  const { colors, radii, shadows, spacing } = useTheme();

  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.lg,
          padding: spacing[padding],
        },
        elevated ? shadows.sm : shadows.none,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    direction: 'rtl',
  },
});
