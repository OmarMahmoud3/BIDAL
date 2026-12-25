import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Divider, Input } from '@/components';
import { APP_CONFIG } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import type { CategoryNode } from '@/features/categories';
import { ITEM_CONDITIONS, TRANSACTION_TYPES } from '@/features/listings';
import { EGYPT_GOVERNORATES } from '@/features/profile';
import { useTheme } from '@/theme';

import { SEARCH_SORT_OPTIONS } from '../constants';
import type { ListingSearchFilters } from '../types';

export interface SearchFiltersPanelProps {
  filters: ListingSearchFilters;
  categories: CategoryNode[];
  priceValidationError: string | null;
  onChange: <K extends keyof ListingSearchFilters>(
    key: K,
    value: ListingSearchFilters[K]
  ) => void;
  onReset: () => void;
}

export function SearchFiltersPanel({
  filters,
  categories,
  priceValidationError,
  onChange,
  onReset,
}: SearchFiltersPanelProps) {
  const { colors, radii, spacing } = useTheme();

  return (
    <Card padding="md">
      <View style={[styles.stack, { gap: spacing.md }]}>
        {/* Sort */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" color="textPrimary">
            ترتيب النتائج
          </AppText>
          <View style={[styles.wrapChips, { gap: spacing.xs }]}>
            {SEARCH_SORT_OPTIONS.map((opt) => {
              const selected = filters.sortBy === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onChange('sortBy', opt.value)}
                  style={[
                    styles.chip,
                    {
                      borderRadius: radii.full,
                      borderColor: selected
                        ? colors.primary
                        : colors.borderStrong,
                      backgroundColor: selected
                        ? colors.primary
                        : colors.surface,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={selected ? 'textInverse' : 'textSecondary'}
                  >
                    {opt.labelAr}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Transaction Type */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" color="textPrimary">
            نوع العملية
          </AppText>
          <View style={[styles.wrapChips, { gap: spacing.xs }]}>
            {TRANSACTION_TYPES.map((t) => {
              const selected = filters.transactionType === t.value;
              return (
                <Pressable
                  key={t.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() =>
                    onChange('transactionType', selected ? null : t.value)
                  }
                  style={[
                    styles.chip,
                    {
                      borderRadius: radii.full,
                      borderColor: selected
                        ? colors.primary
                        : colors.borderStrong,
                      backgroundColor: selected
                        ? colors.primarySoft
                        : colors.surface,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={selected ? 'primary' : 'textSecondary'}
                  >
                    {t.labelAr}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Category */}
        {categories.length > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              الفئة
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.scrollChips, { gap: spacing.xs }]}
            >
              {categories.map((cat) => {
                const selected = filters.categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() =>
                      onChange('categoryId', selected ? null : cat.id)
                    }
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected
                          ? colors.primary
                          : colors.borderStrong,
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surface,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      color={selected ? 'primary' : 'textSecondary'}
                    >
                      {cat.name_ar}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Subject & Grade Level */}
        <View style={[styles.twoCol, { gap: spacing.sm }]}>
          <View style={styles.col}>
            <Input
              label="المادة الدراسية"
              placeholder="مثال: فيزياء"
              value={filters.subject}
              onChangeText={(text) => onChange('subject', text)}
            />
          </View>
          <View style={styles.col}>
            <Input
              label="الصف الدراسي"
              placeholder="مثال: ثالثة ثانوي"
              value={filters.gradeLevel}
              onChangeText={(text) => onChange('gradeLevel', text)}
            />
          </View>
        </View>

        {/* Price Bounds */}
        <View style={{ gap: spacing.xs }}>
          <View style={[styles.twoCol, { gap: spacing.sm }]}>
            <View style={styles.col}>
              <Input
                label={`الحد الأدنى (${APP_CONFIG.currencySymbol})`}
                placeholder="0"
                value={filters.minPriceText}
                onChangeText={(text) => onChange('minPriceText', text)}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={styles.col}>
              <Input
                label={`الحد الأقصى (${APP_CONFIG.currencySymbol})`}
                placeholder="500"
                value={filters.maxPriceText}
                onChangeText={(text) => onChange('maxPriceText', text)}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
          {priceValidationError ? (
            <AuthFeedback tone="error" message={priceValidationError} />
          ) : null}
        </View>

        {/* Condition */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" color="textPrimary">
            حالة المنتج
          </AppText>
          <View style={[styles.wrapChips, { gap: spacing.xs }]}>
            {ITEM_CONDITIONS.map((c) => {
              const selected = filters.condition === c.value;
              return (
                <Pressable
                  key={c.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() =>
                    onChange('condition', selected ? null : c.value)
                  }
                  style={[
                    styles.chip,
                    {
                      borderRadius: radii.full,
                      borderColor: selected
                        ? colors.primary
                        : colors.borderStrong,
                      backgroundColor: selected
                        ? colors.primarySoft
                        : colors.surface,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={selected ? 'primary' : 'textSecondary'}
                  >
                    {c.labelAr}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Governorate & General Area */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label" color="textPrimary">
            المحافظة
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.scrollChips, { gap: spacing.xs }]}
          >
            {EGYPT_GOVERNORATES.map((gov) => {
              const selected = filters.governorate === gov;
              return (
                <Pressable
                  key={gov}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onChange('governorate', selected ? '' : gov)}
                  style={[
                    styles.chip,
                    {
                      borderRadius: radii.full,
                      borderColor: selected
                        ? colors.primary
                        : colors.borderStrong,
                      backgroundColor: selected
                        ? colors.primarySoft
                        : colors.surface,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={selected ? 'primary' : 'textSecondary'}
                  >
                    {gov}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <Input
          label="المنطقة العامة"
          placeholder="مثال: مدينة نصر، الدقي"
          value={filters.area}
          onChangeText={(text) => onChange('area', text)}
        />

        <Divider spacingY="xs" />

        <Button
          label="إعادة تعيين جميع الفلاتر"
          variant="outline"
          size="sm"
          fullWidth
          onPress={onReset}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  scrollChips: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  chip: {
    borderWidth: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  col: {
    flex: 1,
  },
});
