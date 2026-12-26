import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, EmptyState } from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import {
  fetchFavoriteListings,
  useFavorites,
  type FavoriteListingEntry,
} from '@/features/favorites';
import { ProductCard } from '@/features/listings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

type FavoriteModeFilter = 'all' | 'exchange' | 'sale' | 'free';

const FILTER_OPTIONS: { key: FavoriteModeFilter; label: string }[] = [
  { key: 'all', label: 'الكل' },
  { key: 'exchange', label: 'للتبادل' },
  { key: 'sale', label: 'للبيع' },
  { key: 'free', label: 'إهداء مجاني' },
];

export default function FavoritesScreen() {
  const router = useRouter();
  const { colors, radii, shadows, spacing } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { toggleFavorite, refreshFavorites } = useFavorites();

  const [entries, setEntries] = useState<FavoriteListingEntry[]>([]);
  const [modeFilter, setModeFilter] = useState<FavoriteModeFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadFavorites = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setErrorMessage(null);

    try {
      const res = await fetchFavoriteListings();
      if (res.ok && res.data) {
        setEntries(res.data);
      } else {
        setErrorMessage(
          res.errorMessage ?? 'تعذر تحميل قائمة المفضلة حاليًا.'
        );
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadFavorites('refresh');
    }, [loadFavorites])
  );

  const handleRefresh = useCallback(async () => {
    await Promise.all([refreshFavorites(), loadFavorites('refresh')]);
  }, [refreshFavorites, loadFavorites]);

  const handleRemoveEntry = async (listingId: string) => {
    setActionError(null);
    const previous = entries;
    setEntries((prev) => prev.filter((e) => e.listingId !== listingId));

    const res = await toggleFavorite(listingId);
    if (!res.ok) {
      setEntries(previous);
      setActionError(res.errorMessage ?? 'تعذر إزالة الإعلان من المفضلة.');
    }
  };

  const handleOpenListing = (listingId: string) => {
    router.push({
      pathname: ROUTES.listingDetail,
      params: { id: listingId },
    });
  };

  const filteredEntries = useMemo(() => {
    if (modeFilter === 'all') return entries;
    return entries.filter(
      (e) => e.isAvailable && e.listing?.transactionType === modeFilter
    );
  }, [entries, modeFilter]);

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
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
          />
        }
      >
        {/* Stitch _9 Header: Back Circle + Title + Count Pill */}
        <View style={styles.headerRow}>
          <View style={[styles.headerTitleCluster, { gap: spacing.sm }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="رجوع"
              onPress={() => router.back()}
              style={[
                styles.backCircle,
                shadows.sm,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <MaterialIcons
                name="arrow-forward"
                size={20}
                color={colors.textPrimary}
              />
            </Pressable>
            <AppText variant="h2" color="textPrimary">
              المفضلة
            </AppText>
          </View>

          <Badge
            label={`${entries.length} ${entries.length === 1 ? 'عنصر' : 'عناصر'}`}
            tone="primary"
          />
        </View>

        {/* Stitch _9 Mode Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={[styles.chipsRow, { gap: spacing.sm }]}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = modeFilter === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                onPress={() => setModeFilter(opt.key)}
                style={[
                  styles.chipPill,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: radii.full,
                  },
                ]}
              >
                <AppText
                  variant="bodySmall"
                  color={active ? 'textInverse' : 'textSecondary'}
                  style={styles.chipText}
                >
                  {opt.label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>

        {actionError ? <AuthFeedback tone="error" message={actionError} /> : null}

        {isLoading && entries.length === 0 ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ تحميل قائمة المفضلة...
              </AppText>
            </View>
          </Card>
        ) : errorMessage && entries.length === 0 ? (
          <Card>
            <View style={{ gap: spacing.md }}>
              <AuthFeedback tone="error" message={errorMessage} />
              <Button
                label="إعادة المحاولة"
                variant="secondary"
                size="sm"
                fullWidth
                onPress={() => void loadFavorites('initial')}
              />
            </View>
          </Card>
        ) : filteredEntries.length === 0 ? (
          <EmptyState
            badgeLabel="المفضلة"
            title={
              entries.length === 0
                ? 'قائمة المفضلة فارغة'
                : 'لا توجد عناصر في هذا التصنيف'
            }
            description="احفظ الكتب والأدوات الدراسية التي تهمك للوصول إليها بسرعة في أي وقت."
            actionLabel={entries.length === 0 ? 'استكشاف الإعلانات' : 'عرض الكل'}
            onActionPress={() =>
              entries.length === 0
                ? router.replace(ROUTES.home)
                : setModeFilter('all')
            }
          />
        ) : (
          <View style={[styles.gridContainer, { gap: spacing.md }]}>
            {filteredEntries.map((entry) =>
              entry.isAvailable && entry.listing ? (
                <View key={entry.listingId} style={styles.gridItem}>
                  <ProductCard
                    listing={entry.listing}
                    onPress={handleOpenListing}
                    grid
                    isFavorited
                    onToggleFavorite={(id) => void handleRemoveEntry(id)}
                  />
                </View>
              ) : (
                <View key={entry.listingId} style={styles.fullRowItem}>
                  <Card padding="md">
                    <View style={{ gap: spacing.sm }}>
                      <Badge label="غير متاح" tone="neutral" />
                      <AppText variant="bodySmall" color="textSecondary">
                        هذا الإعلان لم يعد متاحًا أو تم حذفه من قِبل صاحبه.
                      </AppText>
                      <Button
                        label="إزالة من المفضلة"
                        variant="outline"
                        size="sm"
                        fullWidth
                        onPress={() => void handleRemoveEntry(entry.listingId)}
                      />
                    </View>
                  </Card>
                </View>
              )
            )}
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
  headerTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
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
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  gridItem: {
    width: '48%',
  },
  fullRowItem: {
    width: '100%',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
