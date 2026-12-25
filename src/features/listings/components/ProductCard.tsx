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
import { LISTING_MODES } from '@/constants';
import { useTheme } from '@/theme';
import { formatEGP } from '@/utils';

import { AVAILABILITY_META, CONDITION_LABELS } from '../constants';
import type { ListingCardItem } from '../types';

export interface ProductCardProps {
  listing: ListingCardItem;
  onPress: (listingId: string) => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ProductCard({
  listing,
  onPress,
  compact = false,
  style,
}: ProductCardProps) {
  const { colors, radii, shadows, spacing } = useTheme();
  const [imageError, setImageError] = useState(false);

  const showImage = Boolean(listing.coverImageUrl) && !imageError;
  const modeMeta = LISTING_MODES[listing.transactionType];
  const availability = AVAILABILITY_META[listing.status];
  const conditionLabel = CONDITION_LABELS[listing.condition];
  const areaLabel = listing.area
    ? `${listing.governorate} - ${listing.area}`
    : listing.governorate;

  const priceDisplay =
    listing.transactionType === 'free'
      ? 'مجانًا'
      : listing.transactionType === 'exchange' && !listing.priceEgp
        ? 'للتبادل'
        : formatEGP(listing.priceEgp);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}، ${priceDisplay}`}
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
        style,
      ]}
    >
      <View
        style={[
          styles.imageBox,
          {
            height: compact ? 124 : 156,
            backgroundColor: colors.surfaceMuted,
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
            <FontAwesome name="book" size={28} color={colors.textMuted} />
          </View>
        )}

        <View style={styles.topBadges}>
          <Badge label={modeMeta.labelAr} tone={listing.transactionType} />
          <Badge label={availability.labelAr} tone={availability.tone} />
        </View>
      </View>

      <View style={[styles.body, { padding: spacing.md, gap: spacing.xs }]}>
        <AppText variant="h3" color="textPrimary" numberOfLines={2}>
          {listing.title}
        </AppText>

        <View style={styles.priceRow}>
          <AppText variant="label" color="primary">
            {priceDisplay}
          </AppText>
          <Badge label={conditionLabel} tone="neutral" />
        </View>

        <View style={[styles.locationRow, { gap: spacing.xs }]}>
          <FontAwesome name="map-marker" size={13} color={colors.textMuted} />
          <AppText
            variant="caption"
            color="textMuted"
            numberOfLines={1}
            style={styles.flexText}
          >
            {areaLabel}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    direction: 'rtl',
  },
  pressed: {
    opacity: 0.9,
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
  topBadges: {
    position: 'absolute',
    top: 8,
    right: 8,
    left: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  body: {
    direction: 'rtl',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  flexText: {
    flex: 1,
  },
});
