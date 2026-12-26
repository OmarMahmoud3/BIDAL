import React from 'react';
import {
  I18nManager,
  Text,
  type TextProps,
  type TextStyle,
} from 'react-native';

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

/**
 * Resolves physical right/left alignment consistently across RTL and LTR runtimes.
 * In React Native, when `I18nManager.isRTL` is true, `Text` mirrors `'right'` to
 * logical END (physical left) and `'left'` to logical START (physical right).
 */
function resolveTextAlign(
  align: TextStyle['textAlign']
): TextStyle['textAlign'] {
  if (!I18nManager.isRTL) {
    return align;
  }
  if (align === 'right') {
    return 'left';
  }
  if (align === 'left') {
    return 'right';
  }
  return align;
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
          textAlign: resolveTextAlign(align),
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
