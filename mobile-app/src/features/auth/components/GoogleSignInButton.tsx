import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components';
import { usePressScale } from '@/shared/animations';
import { useTheme } from '@/theme';

const GOOGLE_LOGO = require('../../../../assets/google-logo.png');

export interface GoogleSignInButtonProps {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/**
 * Google Sign-In button styled per Google Identity Branding Guidelines
 * (white surface, #DADCE0 border, high-contrast label, official Google mark)
 * adapted for BIDAL's Arabic RTL layout.
 */
export function GoogleSignInButton({
  onPress,
  loading = false,
  disabled = false,
}: GoogleSignInButtonProps) {
  const { radii, spacing } = useTheme();
  const isDisabled = disabled || loading;
  const { animatedStyle, onPressIn, onPressOut } = usePressScale({
    disabled: isDisabled,
  });

  return (
    <Animated.View style={[styles.wrapper, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="المتابعة باستخدام Google"
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          {
            borderRadius: radii.md,
            paddingHorizontal: spacing.lg,
            gap: spacing.md,
          },
          pressed && !isDisabled && styles.pressed,
          isDisabled && styles.disabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color="#4285F4" />
        ) : (
          <>
            <AppText variant="label" align="center" style={styles.label}>
              المتابعة باستخدام Google
            </AppText>
            <Image
              source={GOOGLE_LOGO}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityElementsHidden
            />
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  button: {
    minHeight: 48,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DADCE0',
    direction: 'rtl',
  },
  pressed: {
    backgroundColor: '#F8F9FA',
  },
  disabled: {
    opacity: 0.55,
  },
  logoImage: {
    width: 20,
    height: 20,
  },
  label: {
    color: '#1F1F1F',
  },
});
