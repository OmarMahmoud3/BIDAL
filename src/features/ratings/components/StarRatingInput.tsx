import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components';
import { useTheme } from '@/theme';
import { RATING_STAR_LABELS } from '../types';

export interface StarRatingInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  disabled?: boolean;
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: StarRatingInputProps) {
  const { colors, spacing } = useTheme();
  const label = RATING_STAR_LABELS[value] ?? 'اختر التقييم';

  return (
    <View style={[styles.wrap, { gap: spacing.xs }]}>
      <View style={[styles.starsRow, { gap: spacing.sm }]}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= value;
          return (
            <Pressable
              key={star}
              accessibilityRole="button"
              accessibilityLabel={`${star} من 5 نجوم`}
              disabled={disabled}
              onPress={() => onChange(star)}
              style={({ pressed }) => [
                styles.starButton,
                { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
              ]}
            >
              <FontAwesome
                name={filled ? 'star' : 'star-o'}
                size={28}
                color={filled ? colors.warning : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>
      <AppText variant="caption" color="textSecondary" align="center">
        {label} ({value} / 5)
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    direction: 'rtl',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    direction: 'rtl',
  },
  starButton: {
    padding: 4,
  },
});
