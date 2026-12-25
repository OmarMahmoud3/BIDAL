import FontAwesome from '@expo/vector-icons/FontAwesome';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenHeader,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import { useCategories } from '@/features/categories';
import { ProductCard } from '@/features/listings';
import { SearchFiltersPanel, useListingSearch } from '@/features/search';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

export default function SearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';

  const { colors, layout, radii, spacing, typography } = useTheme();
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
            paddingTop: spacing.lg,
            paddingBottom: spacing.xxl,
            maxWidth: contentMaxWidth,
            gap: spacing.md,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          title="البحث والفلترة"
          subtitle="ابحث بالاسم أو الكتاب أو المادة أو الصف الدراسي"
          trailing={
            <Button
              label={
                activeFilterCount > 0
                  ? `الفلاتر (${activeFilterCount})`
                  : showFilters
                    ? 'إخفاء الفلاتر'
                    : 'الفلاتر'
              }
              variant={
                showFilters || activeFilterCount > 0 ? 'primary' : 'secondary'
              }
              size="sm"
              onPress={() => setShowFilters((prev) => !prev)}
            />
          }
        />

        {/* Debounced Arabic RTL Search Input */}
        <View
          style={[
            styles.searchBox,
            {
              minHeight: layout.minTouchTarget,
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
              borderRadius: radii.md,
              paddingHorizontal: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <FontAwesome name="search" size={16} color={colors.textMuted} />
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
              <FontAwesome
                name="times-circle"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}
        </View>

        {/* Collapsible Filters Panel */}
        {showFilters ? (
          <SearchFiltersPanel
            filters={filters}
            categories={categories}
            priceValidationError={priceValidationError}
            onChange={updateFilter}
            onReset={resetFilters}
          />
        ) : null}

        {/* Results Count Header */}
        <View style={styles.resultsHeader}>
          <AppText variant="bodySmall" color="textSecondary">
            {isLoading
              ? 'جارٍ البحث...'
              : `تم العثور على ${totalCount} ${totalCount === 1 ? 'نتيجة' : 'نتائج'}`}
          </AppText>

          {activeFilterCount > 0 || filters.query.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={resetFilters}
            >
              <Badge label="مسح الكل" tone="neutral" />
            </Pressable>
          ) : null}
        </View>

        {/* Results List / Loading / Error / Empty */}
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
            {items.map((item) => (
              <ProductCard
                key={item.id}
                listing={item}
                onPress={handleOpenListing}
              />
            ))}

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
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    direction: 'rtl',
  },
  searchInput: {
    flex: 1,
    writingDirection: 'rtl',
    paddingVertical: 8,
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
