import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components';
import {
  MAX_CARD_STAGGER_INDEX,
  MOTION_DURATIONS,
  MOTION_VALUES,
  useFavoritePop,
  useOnceEntrance,
  usePressScale,
} from '@/shared/animations';
import { useTheme } from '@/theme';
import { formatEGP } from '@/utils';

import { CONDITION_LABELS } from '../constants';
import type { ListingCardItem } from '../types';

export interface ProductCardProps {
  listing: ListingCardItem;
  onPress: (listingId: string) => void;
  compact?: boolean;
  grid?: boolean;
  isFavorited?: boolean;
  onToggleFavorite?: (listingId: string) => void;
  entranceIndex?: number;
  style?: StyleProp<ViewStyle>;
}

export function ProductCard({
  listing,
  onPress,
  compact = false,
  grid = false,
  isFavorited,
  onToggleFavorite,
  entranceIndex,
  style,
}: ProductCardProps) {
  const { colors, radii, shadows, spacing } = useTheme();
  const [imageError, setImageError] = useState(false);

  const shouldAnimateEntrance =
    entranceIndex !== undefined && entranceIndex < MAX_CARD_STAGGER_INDEX;
  const entranceStyle = useOnceEntrance({
    enabled: shouldAnimateEntrance,
    delayMs: shouldAnimateEntrance
      ? entranceIndex * MOTION_DURATIONS.cardStaggerStep
      : 0,
    translateY: MOTION_VALUES.cardTranslateY,
    duration: MOTION_DURATIONS.cardEntrance,
  });
  const {
    animatedStyle: pressScaleStyle,
    onPressIn,
    onPressOut,
  } = usePressScale({ pressedScale: MOTION_VALUES.cardPressScale });
  const favoriteIconStyle = useFavoritePop(Boolean(isFavorited));

  const showImage = Boolean(listing.coverImageUrl) && !imageError;
  const conditionLabel = CONDITION_LABELS[listing.condition];
  const areaLabel = listing.area ?? listing.governorate;

  const modeBadge =
    listing.transactionType === 'exchange'
      ? {
          label: 'للتبادل',
          bg: colors.modeExchangeSoft,
          fg: colors.modeExchange,
          icon: 'swap-horiz' as const,
        }
      : listing.transactionType === 'sale'
        ? {
            label: 'للبيع',
            bg: colors.modeSaleSoft,
            fg: colors.modeSale,
            icon: null,
          }
        : {
            label: 'مجاني',
            bg: colors.modeGiftSoft,
            fg: colors.modeGift,
            icon: null,
          };

  const priceDisplay =
    listing.transactionType === 'free'
      ? 'إهداء مجاني'
      : listing.transactionType === 'exchange' && !listing.priceEgp
        ? 'للتبادل المباشر'
        : formatEGP(listing.priceEgp);

  const priceColor =
    listing.transactionType === 'free'
      ? 'modeGift'
      : listing.transactionType === 'exchange'
        ? 'modeExchange'
        : 'textPrimary';

  return (
    <Animated.View style={[entranceStyle, pressScaleStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}، ${priceDisplay}`}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={() => onPress(listing.id)}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.lg,
            overflow: 'hidden',
          },
          shadows.sm,
          pressed && styles.pressed,
        ]}
      >
      <View
        style={[
          styles.imageBox,
          {
            height: grid ? 128 : compact ? 136 : 164,
            backgroundColor: colors.surfaceLow,
          },
        ]}
      >
        {showImage ? (
          <Image
            source={{ uri: listing.coverImageUrl as string }}
            style={styles.image}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <View style={styles.placeholder}>
            <MaterialIcons
              name="menu-book"
              size={30}
              color={colors.textMuted}
            />
          </View>
        )}

        {/* Top-Right Stitch Mode Pill */}
        <View
          style={[
            styles.modePill,
            { backgroundColor: modeBadge.bg, borderRadius: radii.full },
          ]}
        >
          {modeBadge.icon ? (
            <MaterialIcons
              name={modeBadge.icon}
              size={13}
              color={modeBadge.fg}
            />
          ) : null}
          <AppText
            variant="caption"
            style={[styles.modePillText, { color: modeBadge.fg }]}
          >
            {modeBadge.label}
          </AppText>
        </View>

        {/* Optional Top-Left Floating Heart Button (Stitch _9) */}
        {onToggleFavorite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isFavorited ? 'إزالة من المفضلة' : 'إضافة للمفضلة'
            }
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite(listing.id);
            }}
            style={[
              styles.heartButton,
              shadows.sm,
              { backgroundColor: colors.surface },
            ]}
          >
            <Animated.View style={favoriteIconStyle}>
              <MaterialIcons
                name={isFavorited ? 'favorite' : 'favorite-border'}
                size={18}
                color={isFavorited ? colors.error : colors.textSecondary}
              />
            </Animated.View>
          </Pressable>
        ) : null}
      </View>

      <View
        style={[
          styles.body,
          {
            padding: grid ? spacing.sm + 2 : spacing.md,
            gap: spacing.xs,
          },
        ]}
      >
        <AppText
          variant={grid ? 'label' : 'h3'}
          color="textPrimary"
          numberOfLines={2}
        >
          {listing.title}
        </AppText>

        <AppText
          variant={grid ? 'bodySmall' : 'label'}
          color={priceColor}
          style={styles.priceText}
          numberOfLines={1}
        >
          {priceDisplay}
        </AppText>

        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {areaLabel} • {conditionLabel}
        </AppText>
      </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    direction: 'rtl',
  },
  pressed: {
    opacity: 0.92,
  },
  imageBox: {
    width: '100%',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePill: {
    position: 'absolute',
    top: 8,
    start: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  modePillText: {
    fontWeight: '600',
    fontSize: 11,
  },
  heartButton: {
    position: 'absolute',
    top: 8,
    end: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    direction: 'rtl',
  },
  priceText: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
