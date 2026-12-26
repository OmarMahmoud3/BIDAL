import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card, EmptyState } from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import { useCategories } from '@/features/categories';
import { ProductCard } from '@/features/listings';
import { SearchFiltersPanel, useListingSearch } from '@/features/search';
import { useResponsive } from '@/hooks';
import { createSubtleFadeIn } from '@/shared/animations';
import { useTheme } from '@/theme';

export default function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';

  const { colors, layout, radii, shadows, spacing, typography } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { categories } = useCategories();

  const {
    filters,
    items,
    totalCount,
    hasMore,
    isLoading,
    isLoadingMore,
    errorMessage,
    priceValidationError,
    activeFilterCount,
    updateFilter,
    resetFilters,
    reload,
    loadMore,
  } = useListingSearch(initialQuery);

  const [showFilters, setShowFilters] = useState(false);

  const handleOpenListing = useCallback(
    (listingId: string) => {
      router.push({
        pathname: ROUTES.listingDetail,
        params: { id: listingId },
      });
    },
    [router]
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: spacing.md,
            paddingBottom: spacing.xxxl,
            maxWidth: contentMaxWidth,
            gap: spacing.md,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Stitch _3 Header + Teal Filter Pill with Counter Badge */}
        <View style={styles.headerRow}>
          <AppText variant="h1" color="textPrimary">
            البحث والفلترة
          </AppText>

          <Pressable
            accessibilityRole="button"
            onPress={() => setShowFilters((prev) => !prev)}
            style={[
              styles.filterPillBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radii.full,
              },
            ]}
          >
            <MaterialIcons name="tune" size={18} color={colors.textInverse} />
            <AppText variant="bodySmall" color="textInverse" style={styles.boldText}>
              الفلاتر
            </AppText>
            {activeFilterCount > 0 ? (
              <View
                style={[
                  styles.filterCountBadge,
                  { backgroundColor: colors.surface },
                ]}
              >
                <AppText variant="caption" color="primary" style={styles.boldText}>
                  {activeFilterCount}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* Stitch _3 Full-Pill Search Input */}
        <View
          style={[
            styles.searchPill,
            shadows.sm,
            {
              minHeight: layout.minTouchTarget + 4,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.full,
              paddingHorizontal: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          <MaterialIcons name="search" size={20} color={colors.textMuted} />
          <TextInput
            value={filters.query}
            onChangeText={(text) => updateFilter('query', text)}
            placeholder="ابحث باسم الكتاب، المنتج، المادة، أو الصف..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            textAlign="right"
            style={[
              typography.bodySmall,
              styles.searchInput,
              { color: colors.textPrimary },
            ]}
          />
          {filters.query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مسح نص البحث"
              onPress={() => updateFilter('query', '')}
            >
              <MaterialIcons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Collapsible Filters Panel */}
        {showFilters ? (
          <Animated.View entering={createSubtleFadeIn()}>
            <SearchFiltersPanel
              filters={filters}
              categories={categories}
              priceValidationError={priceValidationError}
              onChange={updateFilter}
              onReset={resetFilters}
            />
          </Animated.View>
        ) : null}

        {/* Results Count & Clear All Row */}
        <View style={styles.resultsHeader}>
          <AppText variant="bodySmall" color="textSecondary">
            {isLoading
              ? 'جارٍ البحث...'
              : `${totalCount} ${totalCount === 1 ? 'نتيجة' : 'نتائج'}`}
          </AppText>

          {activeFilterCount > 0 || filters.query.trim().length > 0 ? (
            <Pressable accessibilityRole="button" onPress={resetFilters}>
              <AppText variant="bodySmall" color="primary" style={styles.boldText}>
                مسح الكل
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {/* Results 2-Column Grid / Loading / Error / Empty */}
        {isLoading ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ البحث في الإعلانات...
              </AppText>
            </View>
          </Card>
        ) : errorMessage ? (
          <Card>
            <View style={{ gap: spacing.md }}>
              <AuthFeedback tone="error" message={errorMessage} />
              <Button
                label="إعادة المحاولة"
                variant="secondary"
                size="sm"
                fullWidth
                onPress={() => void reload()}
              />
            </View>
          </Card>
        ) : items.length === 0 ? (
          <EmptyState
            badgeLabel="نتائج البحث"
            title="لا توجد إعلانات مطابقة"
            description="جرّب تعديل كلمات البحث أو توسيع نطاق السعر والمحافظة."
            actionLabel={
              activeFilterCount > 0 || filters.query.trim().length > 0
                ? 'إعادة تعيين الفلاتر'
                : undefined
            }
            onActionPress={
              activeFilterCount > 0 || filters.query.trim().length > 0
                ? resetFilters
                : undefined
            }
          />
        ) : (
          <View style={{ gap: spacing.md }}>
            <View style={[styles.gridContainer, { gap: spacing.md }]}>
              {items.map((item, idx) => (
                <View key={item.id} style={styles.gridItem}>
                  <ProductCard
                    listing={item}
                    onPress={handleOpenListing}
                    grid
                    entranceIndex={idx}
                  />
                </View>
              ))}
            </View>

            {hasMore ? (
              <Button
                label="تحميل المزيد"
                variant="outline"
                size="md"
                fullWidth
                loading={isLoadingMore}
                disabled={isLoadingMore}
                onPress={() => void loadMore()}
              />
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    direction: 'rtl',
  },
  flex: {
    flex: 1,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  filterPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterCountBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  boldText: {
    fontWeight: '700',
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    direction: 'rtl',
  },
  searchInput: {
    flex: 1,
    writingDirection: 'rtl',
    paddingVertical: 10,
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  gridItem: {
    width: '48%',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
