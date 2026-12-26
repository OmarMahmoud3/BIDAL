import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card, EmptyState } from '@/components';
import { APP_CONFIG, ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import { useCategories, type CategoryNode } from '@/features/categories';
import { ProductCard, useHomeListings } from '@/features/listings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

const BIDAL_LOGO = require('../../assets/bidal-logo.jpeg');

export default function HomeScreen() {
  const router = useRouter();
  const { colors, layout, radii, shadows, spacing, typography } = useTheme();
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

  const firstName =
    profile?.full_name?.trim().split(/\s+/)[0] ?? 'صديق بِدَال';

  const userGeneralArea = profile?.governorate
    ? profile.city
      ? `${profile.governorate} — ${profile.city}`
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
            paddingTop: spacing.md,
            paddingBottom: spacing.xxxl,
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
        {/* Stitch _5 Top Brand Bar: Logo + Location (Right) | Heart + Bell (Left) */}
        <View style={[styles.topBar, { marginBottom: spacing.lg }]}>
          <View style={[styles.brandCluster, { gap: spacing.sm }]}>
            <Image
              source={BIDAL_LOGO}
              style={styles.topLogo}
              resizeMode="cover"
            />
            <View>
              <AppText variant="h3" color="textPrimary">
                {APP_CONFIG.arabicName}
              </AppText>
              <View style={[styles.locationInline, { gap: 3 }]}>
                <MaterialIcons
                  name="location-on"
                  size={13}
                  color={colors.textMuted}
                />
                <AppText variant="caption" color="textMuted" numberOfLines={1}>
                  {userGeneralArea}
                </AppText>
              </View>
            </View>
          </View>

          <View style={[styles.iconActions, { gap: spacing.sm }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="المفضلة"
              onPress={() => router.push(ROUTES.favorites)}
              style={[
                styles.circleIconBtn,
                shadows.sm,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <MaterialIcons
                name="favorite-border"
                size={20}
                color={colors.textPrimary}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="الإشعارات"
              onPress={() => router.push(ROUTES.notifications)}
              style={[
                styles.circleIconBtn,
                shadows.sm,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <MaterialIcons
                name="notifications-none"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>
        </View>

        {/* Stitch _5 Greeting Hero */}
        <View style={{ marginBottom: spacing.md }}>
          <AppText variant="h2" color="textPrimary">
            أهلًا {firstName}
          </AppText>
          <AppText
            variant="bodySmall"
            color="textSecondary"
            style={{ marginTop: spacing.xs }}
          >
            بدّل كتبك القديمة أو اعثر على أدواتك الدراسية من طلاب منطقتك.
          </AppText>
        </View>

        {/* Stitch _5 Pill Search Bar */}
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
              marginBottom: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          <MaterialIcons name="search" size={20} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
            placeholder="ابحث باسم الكتاب، المادة، أو الصف..."
            placeholderTextColor={colors.textMuted}
            textAlign="right"
            style={[
              typography.bodySmall,
              styles.searchInput,
              { color: colors.textPrimary },
            ]}
          />
        </View>

        {/* Stitch _5 Horizontal Category Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.horizontalScroll}
          contentContainerStyle={[
            styles.chipsRow,
            { gap: spacing.sm, marginBottom: spacing.xl },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelectedCategory(null)}
            style={[
              styles.chipPill,
              {
                backgroundColor: !selectedCategory
                  ? colors.primary
                  : colors.surface,
                borderColor: !selectedCategory
                  ? colors.primary
                  : colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <AppText
              variant="bodySmall"
              color={!selectedCategory ? 'textInverse' : 'textSecondary'}
              style={styles.chipText}
            >
              الكل
            </AppText>
          </Pressable>

          {!isCategoriesLoading
            ? categories.map((cat) => {
                const isSelected = selectedCategory?.id === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    accessibilityRole="button"
                    onPress={() =>
                      setSelectedCategory(isSelected ? null : cat)
                    }
                    style={[
                      styles.chipPill,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : colors.surface,
                        borderColor: isSelected
                          ? colors.primary
                          : colors.border,
                        borderRadius: radii.full,
                      },
                    ]}
                  >
                    <AppText
                      variant="bodySmall"
                      color={isSelected ? 'textInverse' : 'textSecondary'}
                      style={styles.chipText}
                    >
                      {cat.name_ar}
                    </AppText>
                  </Pressable>
                );
              })
            : null}
        </ScrollView>

        {/* Stitch _5 Horizontal Featured / Nearby Exchange Section */}
        {recommendedItems.length > 0 && !selectedCategory ? (
          <View style={{ marginBottom: spacing.xl }}>
            <View style={[styles.sectionHeaderRow, { marginBottom: spacing.md }]}>
              <View>
                <AppText variant="h3" color="textPrimary">
                  متاح للتبادل بالقرب منك
                </AppText>
                <AppText variant="caption" color="textMuted">
                  {profile?.governorate
                    ? `إعلانات قريبة في ${profile.governorate}`
                    : 'بدّل كتبك مع طلاب في مرحلتك'}
                </AppText>
              </View>
              <Pressable onPress={() => router.push(ROUTES.search)}>
                <AppText variant="bodySmall" color="primary" style={styles.linkBtn}>
                  عرض الكل
                </AppText>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.horizontalScroll}
              contentContainerStyle={[
                styles.horizontalList,
                { gap: spacing.md },
              ]}
            >
              {recommendedItems.map((item, idx) => (
                <ProductCard
                  key={item.id}
                  listing={item}
                  onPress={handleOpenListing}
                  compact
                  entranceIndex={idx}
                  style={styles.recommendedCard}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Stitch _5 Latest Listings 2-Column Grid */}
        <View>
          <View style={[styles.sectionHeaderRow, { marginBottom: spacing.md }]}>
            <View>
              <AppText variant="h3" color="textPrimary">
                {selectedCategory
                  ? selectedCategory.name_ar
                  : 'أحدث الإعلانات'}
              </AppText>
              <AppText variant="caption" color="textMuted">
                بيع وتبادل وإهداء من طلاب بِدَال
              </AppText>
            </View>
            <Pressable onPress={() => router.push(ROUTES.search)}>
              <AppText variant="bodySmall" color="primary" style={styles.linkBtn}>
                المزيد
              </AppText>
            </Pressable>
          </View>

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
              badgeLabel="الإعلانات"
              title="لا توجد إعلانات متاحة الآن"
              description="كن أول من ينشر كتابًا أو أداة دراسية في هذا القسم."
              actionLabel="إضافة إعلان"
              onActionPress={() => router.push(ROUTES.listingCreate)}
            />
          ) : (
            <View style={{ gap: spacing.md }}>
              <View style={[styles.gridContainer, { gap: spacing.md }]}>
                {latestItems.map((item, idx) => (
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
        </View>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  brandCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  topLogo: {
    width: 40,
    height: 40,
    borderRadius: 11,
  },
  locationInline: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  circleIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  horizontalScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  chipPill: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chipText: {
    fontWeight: '600',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  linkBtn: {
    fontWeight: '600',
  },
  horizontalList: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  recommendedCard: {
    width: 220,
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
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
