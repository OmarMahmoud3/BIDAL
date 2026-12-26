import FontAwesome from '@expo/vector-icons/FontAwesome';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { useTheme } from '@/theme';

export interface SellerRatingSummaryBadgeProps {
  averageRating: number;
  ratingsCount: number;
}

export function SellerRatingSummaryBadge({
  averageRating,
  ratingsCount,
}: SellerRatingSummaryBadgeProps) {
  const { colors, spacing } = useTheme();

  if (ratingsCount <= 0) {
    return (
      <View style={[styles.row, { gap: spacing.xs }]}>
        <FontAwesome name="star-o" size={14} color={colors.textMuted} />
        <AppText variant="caption" color="textMuted">
          لا توجد تقييمات بعد
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.row, { gap: spacing.xs }]}>
      <FontAwesome name="star" size={14} color={colors.warning} />
      <AppText variant="label" color="textPrimary">
        {averageRating.toFixed(1)}
      </AppText>
      <AppText variant="caption" color="textSecondary">
        ({ratingsCount} {ratingsCount === 1 ? 'تقييم' : 'تقييمات'})
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
});
