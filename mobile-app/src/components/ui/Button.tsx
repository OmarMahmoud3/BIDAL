import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { usePressScale } from '@/shared/animations';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  onPressIn,
  onPressOut,
  ...rest
}: ButtonProps) {
  const { colors, layout, radii, spacing } = useTheme();
  const isDisabled = disabled || loading;
  const {
    animatedStyle,
    onPressIn: handleScalePressIn,
    onPressOut: handleScalePressOut,
  } = usePressScale({ disabled: isDisabled });

  const variantStyles: Record<ButtonVariant, { container: ViewStyle; textColor: 'textInverse' | 'primary' | 'textPrimary' | 'error' }> = {
    primary: {
      container: { backgroundColor: colors.primary, borderColor: colors.primary },
      textColor: 'textInverse',
    },
    secondary: {
      container: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
      textColor: 'primary',
    },
    outline: {
      container: { backgroundColor: 'transparent', borderColor: colors.borderStrong },
      textColor: 'textPrimary',
    },
    ghost: {
      container: { backgroundColor: 'transparent', borderColor: 'transparent' },
      textColor: 'primary',
    },
    danger: {
      container: { backgroundColor: colors.error, borderColor: colors.error },
      textColor: 'textInverse',
    },
  };

  const sizeStyles: Record<ButtonSize, ViewStyle> = {
    sm: {
      minHeight: layout.minTouchTarget,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    md: {
      minHeight: 48,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    lg: {
      minHeight: 54,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
    },
  };

  const selectedVariant = variantStyles[variant];

  return (
    <Animated.View style={[fullWidth && styles.fullWidth, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPressIn={(e) => {
          handleScalePressIn();
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          handleScalePressOut();
          onPressOut?.(e);
        }}
        style={({ pressed }) => [
          styles.base,
          { borderRadius: radii.md },
          sizeStyles[size],
          selectedVariant.container,
          fullWidth && styles.fullWidth,
          pressed && !isDisabled && styles.pressed,
          isDisabled && styles.disabled,
          style,
        ]}
        {...rest}
      >
        {loading ? (
          <ActivityIndicator
            size="small"
            color={colors[selectedVariant.textColor]}
          />
        ) : (
          <AppText
            variant="label"
            color={selectedVariant.textColor}
            align="center"
          >
            {label}
          </AppText>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  fullWidth: {
    width: '100%',
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.5,
  },
});
