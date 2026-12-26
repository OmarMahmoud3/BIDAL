import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Badge, ScreenContainer } from '@/components';
import { APP_CONFIG } from '@/constants';
import { useTheme } from '@/theme';

export function AuthLoadingScreen() {
  const { colors, spacing } = useTheme();

  return (
    <ScreenContainer contentStyle={styles.center}>
      <View style={[styles.stack, { gap: spacing.md }]}>
        <Badge label={APP_CONFIG.arabicName} tone="primary" style={styles.badge} />
        <ActivityIndicator size="large" color={colors.primary} />
        <AppText variant="subtitle" color="textPrimary" align="center">
          جارٍ التحقق من الجلسة...
        </AppText>
        <AppText variant="bodySmall" color="textMuted" align="center">
          نجهّز حسابك بأمان
        </AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    alignSelf: 'center',
  },
});
