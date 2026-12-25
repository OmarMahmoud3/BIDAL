import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppText } from '@/components';
import { useTheme } from '@/theme';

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

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="المتابعة باستخدام Google"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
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
          <View style={styles.logoBadge} accessibilityElementsHidden>
            <View style={[styles.dot, { backgroundColor: '#4285F4', top: 0, left: 0 }]} />
            <View style={[styles.dot, { backgroundColor: '#EA4335', top: 0, right: 0 }]} />
            <View style={[styles.dot, { backgroundColor: '#FBBC05', bottom: 0, left: 0 }]} />
            <View style={[styles.dot, { backgroundColor: '#34A853', bottom: 0, right: 0 }]} />
            <View style={styles.logoInner}>
              <Text style={styles.logoGlyph}>G</Text>
            </View>
          </View>
          <AppText
            variant="label"
            align="center"
            style={styles.label}
          >
            المتابعة باستخدام Google
          </AppText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  logoBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dot: {
    position: 'absolute',
    width: 11,
    height: 11,
  },
  logoInner: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4285F4',
    lineHeight: 15,
  },
  label: {
    color: '#1F1F1F',
  },
});
