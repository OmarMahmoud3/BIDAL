import FontAwesome from '@expo/vector-icons/FontAwesome';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/theme';

import { useFavorites } from '../context/FavoritesProvider';

export interface FavoriteButtonProps {
  listingId: string;
  onResult?: (result: {
    ok: boolean;
    isFavorited: boolean;
    errorMessage?: string;
  }) => void;
}

export function FavoriteButton({ listingId, onResult }: FavoriteButtonProps) {
  const { colors, layout, radii } = useTheme();
  const { isFavorited, isToggling, toggleFavorite } = useFavorites();

  const saved = isFavorited(listingId);
  const busy = isToggling(listingId);

  const handlePress = async () => {
    const res = await toggleFavorite(listingId);
    onResult?.(res);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      accessibilityState={{ selected: saved, busy }}
      disabled={busy}
      onPress={() => void handlePress()}
      style={({ pressed }) => [
        styles.button,
        {
          minWidth: layout.minTouchTarget,
          minHeight: layout.minTouchTarget,
          borderRadius: radii.full,
          borderColor: saved ? colors.error : colors.borderStrong,
          backgroundColor: saved ? colors.errorSoft : colors.surface,
        },
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.error} />
      ) : (
        <FontAwesome
          name={saved ? 'heart' : 'heart-o'}
          size={18}
          color={saved ? colors.error : colors.textSecondary}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
