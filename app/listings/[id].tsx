import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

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

  const { colors, radii, spacing } = useTheme();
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

  const galleryWidth = Math.min(width - 32, 608);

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
      ? 'مجانًا (0 ج.م)'
      : listing.transactionType === 'exchange' && !listing.priceEgp
        ? 'للتبادل'
        : formatEGP(listing.priceEgp);
  const locationDisplay = listing.area
    ? `${listing.governorate} - ${listing.area}`
    : listing.governorate;

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="تفاصيل الإعلان"
        subtitle={formatPublishedDateAr(listing.createdAt)}
        trailing={
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
          />
        }
      />

      {actionError ? (
        <View style={{ marginBottom: spacing.md }}>
          <AuthFeedback tone="error" message={actionError} />
        </View>
      ) : null}

      {actionSuccess ? (
        <View style={{ marginBottom: spacing.md }}>
          <AuthFeedback tone="success" message={actionSuccess} />
        </View>
      ) : null}

      {/* Image Gallery */}
      <View
        style={[
          styles.galleryCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.lg,
            marginBottom: spacing.lg,
          },
        ]}
      >
        {listing.imageUrls.length > 0 ? (
          <View>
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
                  style={{ width: galleryWidth, height: 240 }}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>

            {listing.imageUrls.length > 1 ? (
              <View
                style={[
                  styles.galleryFooter,
                  { padding: spacing.sm, gap: spacing.xs },
                ]}
              >
                <AppText variant="caption" color="textMuted">
                  {activeImageIndex + 1} / {listing.imageUrls.length}
                </AppText>
              </View>
            ) : null}
          </View>
        ) : (
          <View
            style={[
              styles.noImageBox,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <FontAwesome name="book" size={40} color={colors.textMuted} />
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

      {/* Main Details Card */}
      <Card style={{ marginBottom: spacing.lg }}>
        <View style={[styles.stack, { gap: spacing.sm }]}>
          <View style={[styles.badgesRow, { gap: spacing.xs }]}>
            <Badge label={modeMeta.labelAr} tone={listing.transactionType} />
            <Badge label={availability.labelAr} tone={availability.tone} />
            <Badge label={conditionLabel} tone="neutral" />
            {listing.categoryNameAr ? (
              <Badge label={listing.categoryNameAr} tone="primary" />
            ) : null}
          </View>

          <AppText variant="h2" color="textPrimary">
            {listing.title}
          </AppText>

          <AppText variant="h2" color="primary">
            {priceDisplay}
          </AppText>

          <Divider spacingY="xs" />

          <AppText variant="label" color="textPrimary">
            الوصف
          </AppText>
          <AppText variant="body" color="textSecondary">
            {listing.description}
          </AppText>

          <Divider spacingY="xs" />

          <View style={{ gap: spacing.xs }}>
            {listing.subject ? (
              <AppText variant="bodySmall" color="textSecondary">
                المادة الدراسية: {listing.subject}
              </AppText>
            ) : null}
            {listing.gradeLevel ? (
              <AppText variant="bodySmall" color="textSecondary">
                الصف الدراسي: {listing.gradeLevel}
              </AppText>
            ) : null}
            <View style={[styles.inlineRow, { gap: spacing.xs }]}>
              <FontAwesome name="map-marker" size={14} color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary">
                المنطقة العامة: {locationDisplay}
              </AppText>
            </View>
          </View>
        </View>
      </Card>

      {/* Public Seller Card (Non-PII Only) */}
      <Card style={{ marginBottom: spacing.lg }}>
        <View style={[styles.sellerRow, { gap: spacing.md }]}>
          <ProfileAvatar
            fullName={listing.seller?.fullName}
            avatarUrl={listing.seller?.avatarUrl}
            size={56}
          />
          <View style={styles.sellerInfo}>
            <AppText variant="caption" color="textMuted">
              البائع / صاحب الإعلان
            </AppText>
            <AppText variant="h3" color="textPrimary">
              {listing.seller?.fullName ?? 'طالب بِدَال'}
            </AppText>
            {listing.seller?.governorate ? (
              <AppText variant="caption" color="textSecondary">
                {listing.seller.area
                  ? `${listing.seller.governorate} - ${listing.seller.area}`
                  : listing.seller.governorate}
              </AppText>
            ) : null}
            {listing.seller?.createdAt ? (
              <AppText variant="caption" color="textMuted">
                {formatMemberSinceAr(listing.seller.createdAt)}
              </AppText>
            ) : null}
            {sellerRating ? (
              <View style={{ marginTop: spacing.xs }}>
                <SellerRatingSummaryBadge
                  averageRating={sellerRating.averageRating}
                  ratingsCount={sellerRating.ratingsCount}
                />
              </View>
            ) : null}
          </View>
        </View>
      </Card>

      {/* Actions: Contact, Favorite, Report */}
      <Card>
        <View style={[styles.stack, { gap: spacing.sm }]}>
          <Button
            label={
              isOwnListing
                ? 'هذا إعلانك الخاص'
                : listing.status !== 'active'
                  ? 'الإعلان غير متاح للتواصل حاليًا'
                  : 'تواصل مع البائع'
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

          <View style={[styles.secondaryActions, { gap: spacing.sm }]}>
            <View style={styles.halfBtn}>
              <Button
                label={isFavorited ? 'في المفضلة' : 'إضافة للمفضلة'}
                variant={isFavorited ? 'secondary' : 'outline'}
                size="md"
                fullWidth
                loading={isFavLoading}
                disabled={isFavLoading}
                onPress={() => void handleToggleFavorite()}
              />
            </View>

            <View style={styles.halfBtn}>
              <Button
                label={showReportBox ? 'إغلاق البلاغ' : 'إبلاغ عن الإعلان'}
                variant="outline"
                size="md"
                fullWidth
                disabled={isOwnListing || isBlockingSeller}
                onPress={() => setShowReportBox((prev) => !prev)}
              />
            </View>
          </View>

          {!isOwnListing ? (
            <Button
              label="حظر البائع وإخفاء إعلاناته"
              variant="ghost"
              size="sm"
              fullWidth
              loading={isBlockingSeller}
              disabled={isBlockingSeller}
              onPress={() => void handleBlockSeller()}
            />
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

          {loadError ? (
            <Button
              label="إعادة التحميل"
              variant="ghost"
              size="sm"
              onPress={() => void fetchDetails()}
            />
          ) : null}
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  galleryCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  noImageBox: {
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryFooter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  sellerInfo: {
    flex: 1,
    direction: 'rtl',
  },
  secondaryActions: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  halfBtn: {
    flex: 1,
  },
  reportBox: {
    borderWidth: 1,
    direction: 'rtl',
  },
  reasonChip: {
    borderWidth: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
