import FontAwesome from '@expo/vector-icons/FontAwesome';
import * as ImagePicker from 'expo-image-picker';
import React from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { AppText, Badge, Button } from '@/components';
import { useTheme } from '@/theme';

import { LISTING_IMAGE_LIMITS } from '../constants';
import type { SelectedListingImage } from '../types';
import { reorderList } from '../utils/imageValidation';

export interface ListingImagePickerProps {
  images: SelectedListingImage[];
  onChange: (next: SelectedListingImage[]) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
  error?: string;
}

export function ListingImagePicker({
  images,
  onChange,
  onError,
  disabled = false,
  error,
}: ListingImagePickerProps) {
  const { colors, radii, spacing } = useTheme();
  const remainingSlots = Math.max(0, LISTING_IMAGE_LIMITS.maxCount - images.length);

  const handlePickImages = async () => {
    if (disabled || remainingSlots <= 0) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      onError?.('يرجى السماح بالوصول إلى مكتبة الصور لإضافة صور للإعلان.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remainingSlots,
      quality: 0.85,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return;
    }

    const accepted: SelectedListingImage[] = [];
    for (const asset of result.assets.slice(0, remainingSlots)) {
      if (
        typeof asset.fileSize === 'number' &&
        asset.fileSize > LISTING_IMAGE_LIMITS.maxBytes
      ) {
        onError?.(
          `تم استبعاد صورة يتجاوز حجمها ${LISTING_IMAGE_LIMITS.maxMegabytesLabel}.`
        );
        continue;
      }

      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        uri: asset.uri,
        mimeType: asset.mimeType,
        fileSize: asset.fileSize,
        fileName: asset.fileName,
      });
    }

    if (accepted.length > 0) {
      onChange([...images, ...accepted].slice(0, LISTING_IMAGE_LIMITS.maxCount));
    }
  };

  const handleRemove = (index: number) => {
    if (disabled) return;
    onChange(images.filter((_, i) => i !== index));
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (disabled) return;
    onChange(reorderList(images, fromIndex, toIndex));
  };

  return (
    <View style={[styles.container, { gap: spacing.sm }]}>
      <View style={styles.headerRow}>
        <AppText variant="label" color="textPrimary">
          صور الإعلان ({images.length} / {LISTING_IMAGE_LIMITS.maxCount})
        </AppText>
        <Badge
          label={`حتى ${LISTING_IMAGE_LIMITS.maxMegabytesLabel}`}
          tone="neutral"
        />
      </View>

      <AppText variant="caption" color="textMuted">
        الصورة الأولى تظهر كصورة رئيسية للإعلان. يُسمح فقط بصور JPG أو PNG أو WebP.
      </AppText>

      <Button
        label={
          remainingSlots > 0
            ? `اختيار صور (${remainingSlots} متاح)`
            : 'تم الوصول للحد الأقصى للصور'
        }
        variant="secondary"
        size="md"
        fullWidth
        disabled={disabled || remainingSlots <= 0}
        onPress={() => void handlePickImages()}
      />

      {error ? (
        <AppText variant="caption" color="error" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}

      {images.length > 0 ? (
        <View style={[styles.grid, { gap: spacing.sm }]}>
          {images.map((item, index) => (
            <View
              key={item.id}
              style={[
                styles.previewCard,
                {
                  borderColor: index === 0 ? colors.primary : colors.border,
                  backgroundColor: colors.surface,
                  borderRadius: radii.md,
                  padding: spacing.xs,
                  gap: spacing.xs,
                },
              ]}
            >
              <View style={[styles.imageWrap, { borderRadius: radii.sm }]}>
                <Image
                  source={{ uri: item.uri }}
                  style={styles.image}
                  resizeMode="cover"
                />
                {index === 0 ? (
                  <View style={styles.coverBadge}>
                    <Badge label="الرئيسية" tone="primary" />
                  </View>
                ) : null}
              </View>

              <View style={[styles.controlsRow, { gap: spacing.xs }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تقديم الصورة"
                  disabled={disabled || index === 0}
                  onPress={() => handleMove(index, index - 1)}
                  style={[
                    styles.iconBtn,
                    {
                      borderColor: colors.borderStrong,
                      borderRadius: radii.xs,
                      opacity: index === 0 || disabled ? 0.35 : 1,
                    },
                  ]}
                >
                  <FontAwesome
                    name="arrow-right"
                    size={13}
                    color={colors.textPrimary}
                  />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تأخير الصورة"
                  disabled={disabled || index === images.length - 1}
                  onPress={() => handleMove(index, index + 1)}
                  style={[
                    styles.iconBtn,
                    {
                      borderColor: colors.borderStrong,
                      borderRadius: radii.xs,
                      opacity: index === images.length - 1 || disabled ? 0.35 : 1,
                    },
                  ]}
                >
                  <FontAwesome
                    name="arrow-left"
                    size={13}
                    color={colors.textPrimary}
                  />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="حذف الصورة"
                  disabled={disabled}
                  onPress={() => handleRemove(index)}
                  style={[
                    styles.iconBtn,
                    {
                      borderColor: colors.error,
                      backgroundColor: colors.errorSoft,
                      borderRadius: radii.xs,
                      opacity: disabled ? 0.35 : 1,
                    },
                  ]}
                >
                  <FontAwesome name="trash" size={13} color={colors.error} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    direction: 'rtl',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  previewCard: {
    width: '48%',
    borderWidth: 1,
  },
  imageWrap: {
    width: '100%',
    height: 112,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  coverBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  iconBtn: {
    flex: 1,
    minHeight: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
