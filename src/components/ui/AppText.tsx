import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import {
  useTheme,
  type ColorToken,
  type TypographyVariant,
} from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorToken;
  align?: TextStyle['textAlign'];
}

export function AppText({
  variant = 'body',
  color = 'textPrimary',
  align = 'right',
  style,
  children,
  ...rest
}: AppTextProps) {
  const { colors, typography } = useTheme();

  return (
    <Text
      style={[
        typography[variant],
        {
          color: colors[color],
          writingDirection: 'rtl',
          textAlign: align,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
