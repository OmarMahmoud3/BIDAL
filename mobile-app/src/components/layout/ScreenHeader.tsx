import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { useTheme } from '@/theme';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  trailing,
}: ScreenHeaderProps) {
  const { spacing } = useTheme();

  return (
    <View style={[styles.container, { marginBottom: spacing.lg }]}>
      <View style={styles.textGroup}>
        <AppText variant="h1" color="textPrimary">
          {title}
        </AppText>
        {subtitle ? (
          <AppText
            variant="bodySmall"
            color="textSecondary"
            style={{ marginTop: spacing.xs }}
          >
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    direction: 'rtl',
    width: '100%',
  },
  textGroup: {
    flex: 1,
  },
  trailing: {
    marginStart: 12,
  },
});
