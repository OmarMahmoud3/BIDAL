import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui';
import { useTheme } from '@/theme';

export interface SectionProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Section({
  title,
  subtitle,
  children,
  style,
}: SectionProps) {
  const { spacing } = useTheme();

  return (
    <View style={[styles.container, { marginBottom: spacing.xl }, style]}>
      {title ? (
        <View style={{ marginBottom: spacing.md }}>
          <AppText variant="h3" color="textPrimary">
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              variant="caption"
              color="textMuted"
              style={{ marginTop: spacing.xxs }}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    direction: 'rtl',
  },
});
