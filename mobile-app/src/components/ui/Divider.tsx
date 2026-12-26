import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type SpacingToken } from '@/theme';

export interface DividerProps {
  spacingY?: SpacingToken;
  style?: StyleProp<ViewStyle>;
}

export function Divider({ spacingY = 'md', style }: DividerProps) {
  const { colors, spacing } = useTheme();

  return (
    <View
      style={[
        styles.line,
        {
          backgroundColor: colors.divider,
          marginVertical: spacing[spacingY],
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  line: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
});
