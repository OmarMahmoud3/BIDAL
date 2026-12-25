import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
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
import {
  fetchFavoriteListings,
  useFavorites,
  type FavoriteListingEntry,
} from '@/features/favorites';
import { ProductCard } from '@/features/listings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

export default function FavoritesScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { toggleFavorite, refreshFavorites } = useFavorites();

  const [entries, setEntries] = useState<FavoriteListingEntry[]>([]);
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
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
          />
        }
      >
        <ScreenHeader
          title="المفضلة"
          subtitle="الإعلانات التي حفظتها للرجوع إليها لاحقًا"
          trailing={
            entries.length > 0 ? (
              <Badge label={`${entries.length}`} tone="primary" />
            ) : null
          }
        />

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
        ) : entries.length === 0 ? (
          <EmptyState
            badgeLabel="المفضلة"
            title="قائمة المفضلة فارغة"
            description="احفظ الكتب والأدوات الدراسية التي تهمك للوصول إليها بسرعة في أي وقت."
            actionLabel="استكشاف الإعلانات"
            onActionPress={() => router.replace(ROUTES.home)}
          />
        ) : (
          <View style={{ gap: spacing.md }}>
            {errorMessage ? (
              <AuthFeedback tone="error" message={errorMessage} />
            ) : null}

            {entries.map((entry) =>
              entry.isAvailable && entry.listing ? (
                <View key={entry.listingId} style={{ gap: spacing.xs }}>
                  <ProductCard
                    listing={entry.listing}
                    onPress={handleOpenListing}
                  />
                  <Button
                    label="إزالة من المفضلة"
                    variant="outline"
                    size="sm"
                    fullWidth
                    onPress={() => void handleRemoveEntry(entry.listingId)}
                  />
                </View>
              ) : (
                <Card key={entry.listingId} padding="md">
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
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
});
