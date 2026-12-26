import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { LISTING_MODES, ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import { useFavorites } from '@/features/favorites';
import {
  AVAILABILITY_META,
  CONDITION_LABELS,
  fetchListingDetailsById,
  startOrGetListingConversation,
  type ListingDetailItem,
} from '@/features/listings';
import { formatMemberSinceAr, ProfileAvatar } from '@/features/profile';
import {
  fetchSellerRatingSummary,
  SellerRatingSummaryBadge,
  type SellerRatingSummary,
} from '@/features/ratings';
import { blockUser, ReportSheetCard } from '@/features/safety';
import { useFavoritePop } from '@/shared/animations';
import { useTheme } from '@/theme';
import { formatEGP } from '@/utils';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

function formatPublishedDateAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `نُشر في ${d.getDate()} ${ARABIC_MONTHS[d.getMonth()] ?? ''} ${d.getFullYear()}`;
}

export default function ListingDetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const listingId = typeof params.id === 'string' ? params.id : '';

  const { colors, radii, shadows, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const {
    isFavorited: checkIsFavorited,
    isToggling: checkIsTogglingFav,
    toggleFavorite,
  } = useFavorites();

  const [listing, setListing] = useState<ListingDetailItem | null>(null);
  const [sellerRating, setSellerRating] = useState<SellerRatingSummary | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isContactLoading, setIsContactLoading] = useState(false);
  const [isBlockingSeller, setIsBlockingSeller] = useState(false);
  const [showReportBox, setShowReportBox] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const actionLockRef = useRef(false);

  const fetchDetails = useCallback(async () => {
    if (!listingId) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setNotFound(false);

    const res = await fetchListingDetailsById(listingId);
    if (res.ok && res.data) {
      setListing(res.data);
      const ratingRes = await fetchSellerRatingSummary(res.data.ownerId);
      if (ratingRes.ok && ratingRes.data) {
        setSellerRating(ratingRes.data);
      }
    } else if (res.notFound) {
      setNotFound(true);
      setLoadError(res.errorMessage ?? 'الإعلان غير متاح.');
    } else {
      setLoadError(res.errorMessage ?? 'تعذر تحميل تفاصيل الإعلان.');
    }

    setIsLoading(false);
  }, [listingId]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!listingId) {
        if (!cancelled) {
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }

      const res = await fetchListingDetailsById(listingId);
      if (cancelled) return;

      if (res.ok && res.data) {
        setListing(res.data);
        const ratingRes = await fetchSellerRatingSummary(res.data.ownerId);
        if (!cancelled && ratingRes.ok && ratingRes.data) {
          setSellerRating(ratingRes.data);
        }
      } else if (res.notFound) {
        setNotFound(true);
        setLoadError(res.errorMessage ?? 'الإعلان غير متاح.');
      } else {
        setLoadError(res.errorMessage ?? 'تعذر تحميل تفاصيل الإعلان.');
      }
      setIsLoading(false);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  const isFavorited = listing ? checkIsFavorited(listing.id) : false;
  const isFavLoading = listing ? checkIsTogglingFav(listing.id) : false;
  const favoriteIconStyle = useFavoritePop(isFavorited);

  const handleToggleFavorite = async () => {
    if (!listing || isFavLoading) return;
    setActionError(null);
    setActionSuccess(null);

    const res = await toggleFavorite(listing.id);
    if (!res.ok) {
      setActionError(res.errorMessage ?? 'تعذر تحديث المفضلة.');
      return;
    }
    setActionSuccess(
      res.isFavorited
        ? 'تمت إضافة الإعلان إلى المفضلة.'
        : 'تمت إزالة الإعلان من المفضلة.'
    );
  };

  const handleContactSeller = async () => {
    if (!listing || actionLockRef.current) return;
    setActionError(null);
    setActionSuccess(null);
    actionLockRef.current = true;
    setIsContactLoading(true);

    try {
      const res = await startOrGetListingConversation(
        listing.id,
        listing.ownerId
      );
      if (!res.ok || !res.conversationId) {
        setActionError(res.errorMessage ?? 'تعذر بدء المحادثة.');
        return;
      }
      router.push({
        pathname: ROUTES.chatRoom,
        params: { id: res.conversationId },
      });
    } finally {
      actionLockRef.current = false;
      setIsContactLoading(false);
    }
  };

  const handleBlockSeller = async () => {
    if (!listing || actionLockRef.current) return;
    setActionError(null);
    setActionSuccess(null);
    actionLockRef.current = true;
    setIsBlockingSeller(true);

    try {
      const res = await blockUser(listing.ownerId);
      if (!res.ok) {
        setActionError(res.errorMessage ?? 'تعذر حظر البائع.');
        return;
      }
      router.replace(ROUTES.home);
    } finally {
      actionLockRef.current = false;
      setIsBlockingSeller(false);
    }
  };

  if (isLoading) {
    return (
      <ScreenContainer>
        <ScreenHeader
          title="تفاصيل الإعلان"
          trailing={
            <Button
              label="رجوع"
              variant="ghost"
              size="sm"
              onPress={() => router.back()}
            />
          }
        />
        <Card>
          <View style={[styles.centerBox, { gap: spacing.sm }]}>
            <ActivityIndicator size="large" color={colors.primary} />
            <AppText variant="bodySmall" color="textSecondary" align="center">
              جارٍ تحميل تفاصيل الإعلان...
            </AppText>
          </View>
        </Card>
      </ScreenContainer>
    );
  }

  if (notFound || !listing) {
    return (
      <ScreenContainer scrollable>
        <ScreenHeader
          title="تفاصيل الإعلان"
          trailing={
            <Button
              label="رجوع"
              variant="ghost"
              size="sm"
              onPress={() => router.back()}
            />
          }
        />
        <EmptyState
          badgeLabel="غير متاح"
          title="الإعلان غير موجود أو غير متاح"
          description={
            loadError ?? 'قد يكون هذا الإعلان تم حذفه أو لم يعد متاحًا للعرض.'
          }
          actionLabel="العودة للرئيسية"
          onActionPress={() => router.replace(ROUTES.home)}
        />
      </ScreenContainer>
    );
  }

  const isOwnListing = user?.id === listing.ownerId;
  const modeMeta = LISTING_MODES[listing.transactionType];
  const availability = AVAILABILITY_META[listing.status];
  const conditionLabel = CONDITION_LABELS[listing.condition];
  const priceDisplay =
    listing.transactionType === 'free'
      ? 'إهداء مجاني'
      : listing.transactionType === 'exchange' && !listing.priceEgp
        ? 'للتبادل المباشر'
        : formatEGP(listing.priceEgp);
  const locationDisplay = listing.area
    ? `${listing.governorate} — ${listing.area}`
    : listing.governorate;

  const galleryWidth = Math.min(width, 640);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      {/* Stitch _4 Top Bar */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          onPress={() => router.back()}
          style={[
            styles.circleBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <MaterialIcons
            name="arrow-forward"
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>

        <AppText variant="h3" color="textPrimary">
          تفاصيل الإعلان
        </AppText>

        {!isOwnListing ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إبلاغ عن الإعلان"
            onPress={() => setShowReportBox((prev) => !prev)}
            style={[
              styles.circleBtn,
              {
                backgroundColor: showReportBox
                  ? colors.errorSoft
                  : colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <MaterialIcons
              name="outlined-flag"
              size={20}
              color={showReportBox ? colors.error : colors.textSecondary}
            />
          </Pressable>
        ) : (
          <View style={styles.circleSpacer} />
        )}
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        showsVerticalScrollIndicator={false}
      >
        {/* Stitch _4 Full-Width Image Carousel with Counter & Dots */}
        <View
          style={[styles.galleryWrap, { backgroundColor: colors.surfaceLow }]}
        >
          {listing.imageUrls.length > 0 ? (
            <>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => {
                  const idx = Math.round(
                    e.nativeEvent.contentOffset.x / Math.max(galleryWidth, 1)
                  );
                  setActiveImageIndex(
                    Math.max(0, Math.min(idx, listing.imageUrls.length - 1))
                  );
                }}
              >
                {listing.imageUrls.map((url, idx) => (
                  <Image
                    key={`${url}-${idx}`}
                    source={{ uri: url }}
                    style={{ width: galleryWidth, height: 260 }}
                    resizeMode="cover"
                  />
                ))}
              </ScrollView>

              {listing.imageUrls.length > 1 ? (
                <>
                  <View style={styles.counterPill}>
                    <AppText variant="caption" color="textInverse">
                      {activeImageIndex + 1} / {listing.imageUrls.length}
                    </AppText>
                  </View>
                  <View style={styles.dotsRow}>
                    {listing.imageUrls.map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.dot,
                          i === activeImageIndex && styles.dotActive,
                        ]}
                      />
                    ))}
                  </View>
                </>
              ) : null}
            </>
          ) : (
            <View style={styles.noImageBox}>
              <MaterialIcons
                name="menu-book"
                size={44}
                color={colors.textMuted}
              />
              <AppText
                variant="caption"
                color="textMuted"
                style={{ marginTop: spacing.xs }}
              >
                لا توجد صور مرفقة لهذا الإعلان
              </AppText>
            </View>
          )}
        </View>

        <View
          style={[
            styles.bodyContainer,
            { padding: spacing.lg, gap: spacing.lg },
          ]}
        >
          {actionError ? (
            <AuthFeedback tone="error" message={actionError} />
          ) : null}

          {actionSuccess ? (
            <AuthFeedback tone="success" message={actionSuccess} />
          ) : null}

          {showReportBox ? (
            <ReportSheetCard
              title="الإبلاغ عن الإعلان أو البائع"
              targetListingId={listing.id}
              targetUserId={listing.ownerId}
              onSuccess={(msg) => {
                setShowReportBox(false);
                setActionSuccess(msg);
              }}
              onCancel={() => setShowReportBox(false)}
            />
          ) : null}

          {/* Badges + Title + Price & Date */}
          <View style={{ gap: spacing.sm }}>
            <View style={[styles.badgesRow, { gap: spacing.xs }]}>
              <Badge label={modeMeta.labelAr} tone={listing.transactionType} />
              <Badge label={availability.labelAr} tone={availability.tone} />
              <Badge label={conditionLabel} tone="neutral" />
            </View>

            <AppText variant="h2" color="textPrimary">
              {listing.title}
            </AppText>

            <View style={styles.priceDateRow}>
              <AppText variant="h3" color="primary" style={styles.priceNum}>
                {priceDisplay}
              </AppText>
              <AppText variant="caption" color="textMuted">
                {formatPublishedDateAr(listing.createdAt)}
              </AppText>
            </View>
          </View>

          {/* Stitch _4 Description & 2-Column Metadata Card */}
          <Card>
            <View style={[styles.stack, { gap: spacing.md }]}>
              <AppText variant="h3" color="textPrimary">
                الوصف والتفاصيل
              </AppText>
              <AppText variant="body" color="textSecondary">
                {listing.description}
              </AppText>

              <Divider spacingY="xs" />

              <View style={[styles.metaGrid, { gap: spacing.md }]}>
                {listing.subject ? (
                  <View style={styles.metaCell}>
                    <AppText variant="caption" color="textMuted">
                      المادة الدراسية
                    </AppText>
                    <AppText variant="label" color="textPrimary">
                      {listing.subject}
                    </AppText>
                  </View>
                ) : null}

                {listing.gradeLevel ? (
                  <View style={styles.metaCell}>
                    <AppText variant="caption" color="textMuted">
                      المرحلة / الصف
                    </AppText>
                    <AppText variant="label" color="textPrimary">
                      {listing.gradeLevel}
                    </AppText>
                  </View>
                ) : null}

                <View style={styles.metaCell}>
                  <AppText variant="caption" color="textMuted">
                    المنطقة العامة
                  </AppText>
                  <AppText variant="label" color="textPrimary">
                    {locationDisplay}
                  </AppText>
                </View>

                {listing.categoryNameAr ? (
                  <View style={styles.metaCell}>
                    <AppText variant="caption" color="textMuted">
                      التصنيف
                    </AppText>
                    <AppText variant="label" color="textPrimary">
                      {listing.categoryNameAr}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </View>
          </Card>

          {/* Stitch _4 Seller Card + Rating Pill + Safety Banner */}
          <Card>
            <View style={[styles.stack, { gap: spacing.md }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`عرض الملف الشخصي والتقييمات لـ ${listing.seller?.fullName ?? 'طالب بِدَال'}`}
                onPress={() =>
                  router.push({
                    pathname: ROUTES.userProfile,
                    params: { id: listing.seller?.id ?? listing.ownerId },
                  })
                }
                style={({ pressed }) => [
                  styles.sellerLinkBox,
                  { gap: spacing.sm, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <View style={[styles.sellerRow, { gap: spacing.md }]}>
                  <ProfileAvatar
                    fullName={listing.seller?.fullName}
                    avatarUrl={listing.seller?.avatarUrl}
                    size={48}
                  />
                  <View style={styles.flex}>
                    <AppText variant="h3" color="textPrimary" numberOfLines={1}>
                      {listing.seller?.fullName ?? 'طالب بِدَال'}
                    </AppText>
                    {listing.seller?.createdAt ? (
                      <AppText variant="caption" color="textMuted" numberOfLines={1}>
                        {formatMemberSinceAr(listing.seller.createdAt)}
                      </AppText>
                    ) : null}
                  </View>

                  <MaterialIcons
                    name="chevron-left"
                    size={22}
                    color={colors.textMuted}
                  />
                </View>

                <View style={[styles.sellerMetaFooter, { gap: spacing.sm }]}>
                  {sellerRating ? (
                    <View
                      style={[
                        styles.ratingPill,
                        {
                          backgroundColor: colors.warningSoft,
                          borderRadius: radii.full,
                        },
                      ]}
                    >
                      <SellerRatingSummaryBadge
                        averageRating={sellerRating.averageRating}
                        ratingsCount={sellerRating.ratingsCount}
                      />
                    </View>
                  ) : null}

                  <AppText variant="caption" color="primary" style={styles.boldText}>
                    عرض الملف الشخصي والتقييمات
                  </AppText>
                </View>
              </Pressable>

              {/* Built-in Safety Banner (Stitch _4) */}
              <View
                style={[
                  styles.safetyNote,
                  {
                    backgroundColor: colors.surfaceLow,
                    borderRadius: radii.md,
                    padding: spacing.sm + 2,
                    gap: spacing.sm,
                  },
                ]}
              >
                <MaterialIcons
                  name="verified-user"
                  size={18}
                  color={colors.primary}
                />
                <AppText
                  variant="caption"
                  color="textSecondary"
                  style={styles.flex}
                >
                  بِدَال وسيط للتواصل فقط؛ اتفق على التسليم في مكان عام ولا تشارك بياناتك الخاصة.
                </AppText>
              </View>

              {!isOwnListing ? (
                <Button
                  label="حظر البائع وإخفاء إعلاناته"
                  variant="ghost"
                  size="sm"
                  loading={isBlockingSeller}
                  disabled={isBlockingSeller}
                  onPress={() => void handleBlockSeller()}
                />
              ) : null}
            </View>
          </Card>

          {loadError ? (
            <Button
              label="إعادة التحميل"
              variant="outline"
              size="sm"
              onPress={() => void fetchDetails()}
            />
          ) : null}
        </View>
      </ScrollView>

      {/* Stitch _4 Sticky Bottom CTA Bar */}
      <View
        style={[
          styles.stickyBar,
          shadows.sm,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm + 2,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={styles.flex}>
          <Button
            label={
              isOwnListing
                ? 'هذا إعلانك الخاص'
                : listing.status !== 'active'
                  ? 'الإعلان غير متاح حاليًا'
                  : 'ابدأ المحادثة'
            }
            variant="primary"
            size="lg"
            fullWidth
            loading={isContactLoading}
            disabled={
              isOwnListing || listing.status !== 'active' || isContactLoading
            }
            onPress={() => void handleContactSeller()}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isFavorited ? 'إزالة من المفضلة' : 'إضافة للمفضلة'
          }
          disabled={isFavLoading}
          onPress={() => void handleToggleFavorite()}
          style={[
            styles.favSquareBtn,
            {
              backgroundColor: isFavorited ? colors.errorSoft : colors.surface,
              borderColor: isFavorited ? colors.error : colors.borderStrong,
              borderRadius: radii.md,
            },
          ]}
        >
          <Animated.View style={favoriteIconStyle}>
            <MaterialIcons
              name={isFavorited ? 'favorite' : 'favorite-border'}
              size={24}
              color={isFavorited ? colors.error : colors.textPrimary}
            />
          </Animated.View>
        </Pressable>
      </View>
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
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  topBar: {
    height: 56,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleSpacer: {
    width: 38,
  },
  galleryWrap: {
    width: '100%',
    position: 'relative',
  },
  noImageBox: {
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterPill: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(24, 28, 28, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#FFFFFF',
  },
  bodyContainer: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    direction: 'rtl',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  priceDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  priceNum: {
    fontVariant: ['tabular-nums'],
  },
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  metaCell: {
    width: '47%',
    gap: 2,
  },
  sellerLinkBox: {
    width: '100%',
    direction: 'rtl',
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  sellerMetaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  boldText: {
    fontWeight: '600',
  },
  ratingPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  safetyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    direction: 'rtl',
  },
  favSquareBtn: {
    width: 54,
    height: 54,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
