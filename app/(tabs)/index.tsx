import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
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
  Section,
} from '@/components';
import { APP_CONFIG, ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import {
  CategoryListSection,
  useCategories,
  type CategoryNode,
} from '@/features/categories';
import { ProductCard, useHomeListings } from '@/features/listings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

export default function HomeScreen() {
  const router = useRouter();
  const { colors, layout, radii, spacing, typography } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { profile } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryNode | null>(
    null
  );

  const {
    categories,
    isLoading: isCategoriesLoading,
    isRefreshing: isCategoriesRefreshing,
    errorMessage: categoriesError,
    reload: reloadCategories,
    refresh: refreshCategories,
  } = useCategories();

  const {
    latestItems,
    recommendedItems,
    hasMore,
    isLoading: isListingsLoading,
    isLoadingMore,
    errorMessage: listingsError,
    reload: reloadListings,
    loadMore,
  } = useHomeListings({
    categoryId: selectedCategory?.id ?? null,
    governorate: profile?.governorate ?? null,
  });

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([refreshCategories(), reloadListings()]);
  }, [refreshCategories, reloadListings]);

  const handleOpenListing = useCallback(
    (listingId: string) => {
      router.push({
        pathname: ROUTES.listingDetail,
        params: { id: listingId },
      });
    },
    [router]
  );

  const handleSearchSubmit = () => {
    const trimmed = searchQuery.trim();
    router.push({
      pathname: ROUTES.search,
      params: trimmed ? { q: trimmed } : undefined,
    });
  };

  const userGeneralArea = profile?.governorate
    ? profile.city
      ? `${profile.governorate} - ${profile.city}`
      : profile.governorate
    : 'كل محافظات مصر';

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
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isCategoriesRefreshing}
            onRefresh={() => void handleRefreshAll()}
            tintColor={colors.primary}
          />
        }
      >
        {/* 1. Brand Identity Header */}
        <ScreenHeader
          title={APP_CONFIG.arabicName}
          subtitle={APP_CONFIG.tagline}
          trailing={
            <Button
              label="إضافة إعلان"
              variant="primary"
              size="sm"
              onPress={() => router.push(ROUTES.listingCreate)}
            />
          }
        />

        {/* 2. General Area Pill */}
        <View style={[styles.areaBar, { marginBottom: spacing.md, gap: spacing.xs }]}>
          <FontAwesome name="map-marker" size={14} color={colors.primary} />
          <AppText variant="caption" color="textSecondary">
            المنطقة العامة: {userGeneralArea}
          </AppText>
        </View>

        {/* 3. Search Bar */}
        <View
          style={[
            styles.searchBox,
            {
              minHeight: layout.minTouchTarget,
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
              borderRadius: radii.md,
              paddingHorizontal: spacing.md,
              marginBottom: spacing.xl,
              gap: spacing.sm,
            },
          ]}
        >
          <FontAwesome name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
            placeholder="ابحث عن كتاب، ملزمة، أو أداة دراسية..."
            placeholderTextColor={colors.textMuted}
            textAlign="right"
            style={[
              typography.bodySmall,
              styles.searchInput,
              { color: colors.textPrimary },
            ]}
          />
          {searchQuery.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تنفيذ البحث"
              onPress={handleSearchSubmit}
            >
              <Badge label="بحث" tone="primary" />
            </Pressable>
          ) : null}
        </View>

        {/* 4. Categories */}
        <CategoryListSection
          categories={categories}
          isLoading={isCategoriesLoading}
          errorMessage={categoriesError}
          onRetry={() => void reloadCategories()}
          onSelectCategory={setSelectedCategory}
        />

        {/* 5. Recommended Products (Real Supabase Data) */}
        {recommendedItems.length > 0 && !selectedCategory ? (
          <Section
            title="منتجات مقترحة لك"
            subtitle={
              profile?.governorate
                ? `إعلانات قريبة في ${profile.governorate}`
                : 'أبرز الكتب والأدوات المتاحة للطلاب'
            }
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[
                styles.horizontalList,
                { gap: spacing.md },
              ]}
            >
              {recommendedItems.map((item) => (
                <ProductCard
                  key={item.id}
                  listing={item}
                  onPress={handleOpenListing}
                  compact
                  style={styles.recommendedCard}
                />
              ))}
            </ScrollView>
          </Section>
        ) : null}

        {/* 6. Latest Listings (Paginated Real Supabase Data) */}
        <Section
          title={
            selectedCategory
              ? `إعلانات: ${selectedCategory.name_ar}`
              : 'أحدث الإعلانات'
          }
          subtitle="إعلانات الطلاب النشطة والمتاحة الآن"
        >
          {selectedCategory ? (
            <View style={[styles.filterRow, { marginBottom: spacing.md }]}>
              <Badge label={selectedCategory.name_ar} tone="primary" />
              <Button
                label="عرض الكل"
                variant="ghost"
                size="sm"
                onPress={() => setSelectedCategory(null)}
              />
            </View>
          ) : null}

          {isListingsLoading && latestItems.length === 0 ? (
            <Card>
              <View style={[styles.loadingBox, { gap: spacing.sm }]}>
                <ActivityIndicator size="large" color={colors.primary} />
                <AppText
                  variant="bodySmall"
                  color="textSecondary"
                  align="center"
                >
                  جارٍ تحميل أحدث الإعلانات...
                </AppText>
              </View>
            </Card>
          ) : listingsError && latestItems.length === 0 ? (
            <Card>
              <View style={{ gap: spacing.md }}>
                <AuthFeedback tone="error" message={listingsError} />
                <Button
                  label="إعادة المحاولة"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onPress={() => void reloadListings()}
                />
              </View>
            </Card>
          ) : latestItems.length === 0 ? (
            <EmptyState
              badgeLabel="أحدث الإعلانات"
              title="لا توجد إعلانات متاحة حاليًا"
              description={
                selectedCategory
                  ? `لا توجد إعلانات نشطة في "${selectedCategory.name_ar}" بعد. كن أول من ينشر!`
                  : 'كن أول من يضيف كتابًا أو أداة دراسية للتبادل أو البيع أو الإهداء.'
              }
              actionLabel="إضافة إعلان"
              onActionPress={() => router.push(ROUTES.listingCreate)}
            />
          ) : (
            <View style={{ gap: spacing.md }}>
              {latestItems.map((item) => (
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
        </Section>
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
  areaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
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
  horizontalList: {
    flexDirection: 'row',
    direction: 'rtl',
    paddingVertical: 2,
  },
  recommendedCard: {
    width: 230,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
