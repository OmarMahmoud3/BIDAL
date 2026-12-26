import React, { useState } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { createSubtleFadeIn } from '@/shared/animations';
import { useTheme } from '@/theme';

import { AppText } from './AppText';

export interface InputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  helperText,
  error,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const { colors, layout, radii, spacing, typography } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const borderColor = error
    ? colors.error
    : isFocused
      ? colors.primary
      : colors.borderStrong;

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? (
        <AppText
          variant="label"
          color="textPrimary"
          style={{ marginBottom: spacing.xs }}
        >
          {label}
        </AppText>
      ) : null}

      <TextInput
        placeholderTextColor={colors.textMuted}
        textAlign="right"
        style={[
          typography.body,
          styles.input,
          {
            minHeight: layout.minTouchTarget,
            backgroundColor: colors.surface,
            borderColor,
            borderRadius: radii.md,
            color: colors.textPrimary,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          },
          style,
        ]}
        onFocus={(e) => {
          setIsFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setIsFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />

      {error ? (
        <Animated.View entering={createSubtleFadeIn()}>
          <AppText
            variant="caption"
            color="error"
            style={{ marginTop: spacing.xs }}
            accessibilityRole="alert"
          >
            {error}
          </AppText>
        </Animated.View>
      ) : helperText ? (
        <AppText
          variant="caption"
          color="textMuted"
          style={{ marginTop: spacing.xs }}
        >
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    direction: 'rtl',
  },
  input: {
    borderWidth: 1,
    writingDirection: 'rtl',
  },
});
