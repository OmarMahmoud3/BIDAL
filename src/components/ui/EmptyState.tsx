import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Badge, type BadgeTone } from './Badge';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  description: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  actionLabel?: string;
  onActionPress?: () => void;
}

export function EmptyState({
  title,
  description,
  badgeLabel,
  badgeTone = 'primary',
  actionLabel,
  onActionPress,
}: EmptyStateProps) {
  const { colors, radii, spacing } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.lg,
          padding: spacing.xxl,
          gap: spacing.sm,
        },
      ]}
    >
      {badgeLabel ? (
        <Badge
          label={badgeLabel}
          tone={badgeTone}
          style={styles.badge}
        />
      ) : null}

      <AppText variant="h3" color="textPrimary" align="center">
        {title}
      </AppText>

      <AppText variant="bodySmall" color="textSecondary" align="center">
        {description}
      </AppText>

      {actionLabel && onActionPress ? (
        <View style={{ marginTop: spacing.sm }}>
          <Button
            label={actionLabel}
            variant="secondary"
            size="sm"
            onPress={onActionPress}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    direction: 'rtl',
    width: '100%',
  },
  badge: {
    alignSelf: 'center',
  },
});
