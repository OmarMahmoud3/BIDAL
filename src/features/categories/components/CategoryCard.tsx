import FontAwesome from '@expo/vector-icons/FontAwesome';
import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText, Badge } from '@/components';
import { useTheme } from '@/theme';

import type { CategoryNode } from '../types';
import { resolveCategoryIconName } from '../utils/categoryTree';

export interface CategoryCardProps {
  category: CategoryNode;
  selected?: boolean;
  onPress?: (category: CategoryNode) => void;
  style?: StyleProp<ViewStyle>;
}

export function CategoryCard({
  category,
  selected = false,
  onPress,
  style,
}: CategoryCardProps) {
  const { colors, layout, radii, shadows, spacing } = useTheme();
  const [imageError, setImageError] = useState(false);

  const showImage = Boolean(category.image_url) && !imageError;
  const iconName = resolveCategoryIconName(category.icon_name);
  const subcategoryCount = category.children.length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={category.name_ar}
      accessibilityState={{ selected }}
      onPress={() => onPress?.(category)}
      style={({ pressed }) => [
        styles.card,
        {
          minHeight: layout.minTouchTarget * 2,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          borderRadius: radii.lg,
          padding: spacing.md,
          gap: spacing.sm,
        },
        shadows.sm,
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.topRow}>
        <View
          style={[
            styles.mediaBox,
            {
              backgroundColor: selected ? colors.primary : colors.primarySoft,
              borderRadius: radii.md,
            },
          ]}
        >
          {showImage ? (
            <Image
              source={{ uri: category.image_url as string }}
              style={[styles.image, { borderRadius: radii.md }]}
              resizeMode="cover"
              onError={() => setImageError(true)}
            />
          ) : (
            <FontAwesome
              name={iconName}
              size={20}
              color={selected ? colors.textInverse : colors.primary}
            />
          )}
        </View>

        {subcategoryCount > 0 ? (
          <Badge
            label={`${subcategoryCount} فرعي`}
            tone={selected ? 'primary' : 'neutral'}
          />
        ) : null}
      </View>

      <View style={{ gap: spacing.xxs }}>
        <AppText
          variant="label"
          color={selected ? 'primary' : 'textPrimary'}
          numberOfLines={2}
        >
          {category.name_ar}
        </AppText>

        {category.description_ar ? (
          <AppText
            variant="caption"
            color="textMuted"
            numberOfLines={2}
          >
            {category.description_ar}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    direction: 'rtl',
    justifyContent: 'space-between',
  },
  pressed: {
    opacity: 0.88,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  mediaBox: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: 42,
    height: 42,
  },
});
