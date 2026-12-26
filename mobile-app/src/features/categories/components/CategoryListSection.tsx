import FontAwesome from '@expo/vector-icons/FontAwesome';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  Section,
} from '@/components';
import { AuthFeedback } from '@/features/auth';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

import type { CategoryNode } from '../types';
import { resolveCategoryIconName } from '../utils/categoryTree';

import { CategoryCard } from './CategoryCard';

export interface CategoryListSectionProps {
  categories: CategoryNode[];
  isLoading: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onSelectCategory?: (category: CategoryNode | null) => void;
}

export function CategoryListSection({
  categories,
  isLoading,
  errorMessage,
  onRetry,
  onSelectCategory,
}: CategoryListSectionProps) {
  const { colors, radii, spacing } = useTheme();
  const { isCompact, isExpanded } = useResponsive();

  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<
    string | null
  >(null);

  const selectedParent = useMemo(
    () => categories.find((c) => c.id === selectedParentId) ?? null,
    [categories, selectedParentId]
  );

  const handleParentPress = (category: CategoryNode) => {
    if (selectedParentId === category.id) {
      setSelectedParentId(null);
      setSelectedSubcategoryId(null);
      onSelectCategory?.(null);
      return;
    }

    setSelectedParentId(category.id);
    setSelectedSubcategoryId(null);
    onSelectCategory?.(category);
  };

  const handleSubcategoryPress = (sub: CategoryNode) => {
    if (selectedSubcategoryId === sub.id) {
      setSelectedSubcategoryId(null);
      onSelectCategory?.(selectedParent);
      return;
    }

    setSelectedSubcategoryId(sub.id);
    onSelectCategory?.(sub);
  };

  const cardWidth = isCompact ? '100%' : isExpanded ? '31.5%' : '48%';

  return (
    <Section
      title="تصفح حسب التصنيف"
      subtitle="اختر القسم المناسب للكتب أو الأدوات الدراسية"
    >
      {isLoading && categories.length === 0 ? (
        <Card>
          <View style={[styles.loadingBox, { gap: spacing.sm }]}>
            <ActivityIndicator size="large" color={colors.primary} />
            <AppText variant="bodySmall" color="textSecondary" align="center">
              جارٍ تحميل التصنيفات...
            </AppText>
          </View>
        </Card>
      ) : errorMessage && categories.length === 0 ? (
        <Card>
          <View style={{ gap: spacing.md }}>
            <AuthFeedback tone="error" message={errorMessage} />
            <Button
              label="إعادة المحاولة"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={onRetry}
            />
          </View>
        </Card>
      ) : categories.length === 0 ? (
        <EmptyState
          badgeLabel="التصنيفات"
          title="لا توجد تصنيفات متاحة حاليًا"
          description="ستظهر التصنيفات هنا فور إضافتها وتفعيلها في المنصة."
          actionLabel="تحديث"
          onActionPress={onRetry}
        />
      ) : (
        <View style={{ gap: spacing.md }}>
          {errorMessage ? (
            <AuthFeedback tone="error" message={errorMessage} />
          ) : null}

          <View style={[styles.grid, { gap: spacing.sm }]}>
            {categories.map((cat) => (
              <CategoryCard
                key={cat.id}
                category={cat}
                selected={selectedParentId === cat.id}
                onPress={handleParentPress}
                style={{ width: cardWidth }}
              />
            ))}
          </View>

          {selectedParent && selectedParent.children.length > 0 ? (
            <Card padding="md">
              <View style={{ gap: spacing.sm }}>
                <View style={styles.subHeader}>
                  <AppText variant="label" color="primary">
                    التصنيفات الفرعية — {selectedParent.name_ar}
                  </AppText>
                  <Badge
                    label={`${selectedParent.children.length}`}
                    tone="primary"
                  />
                </View>

                <View style={[styles.subChips, { gap: spacing.xs }]}>
                  {selectedParent.children.map((sub) => {
                    const isSubSelected = selectedSubcategoryId === sub.id;
                    return (
                      <Pressable
                        key={sub.id}
                        accessibilityRole="button"
                        accessibilityLabel={sub.name_ar}
                        accessibilityState={{ selected: isSubSelected }}
                        onPress={() => handleSubcategoryPress(sub)}
                        style={[
                          styles.subChip,
                          {
                            borderRadius: radii.full,
                            borderColor: isSubSelected
                              ? colors.primary
                              : colors.borderStrong,
                            backgroundColor: isSubSelected
                              ? colors.primary
                              : colors.surface,
                            paddingHorizontal: spacing.md,
                            paddingVertical: spacing.xs,
                            gap: spacing.xs,
                          },
                        ]}
                      >
                        <FontAwesome
                          name={resolveCategoryIconName(sub.icon_name)}
                          size={13}
                          color={
                            isSubSelected
                              ? colors.textInverse
                              : colors.primary
                          }
                        />
                        <AppText
                          variant="caption"
                          color={isSubSelected ? 'textInverse' : 'textPrimary'}
                        >
                          {sub.name_ar}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </Card>
          ) : null}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
    justifyContent: 'space-between',
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  subChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  subChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 36,
    direction: 'rtl',
  },
});
