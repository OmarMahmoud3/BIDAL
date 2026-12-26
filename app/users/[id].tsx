import FontAwesome from '@expo/vector-icons/FontAwesome';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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

import {
  AppText,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  Section,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import {
  fetchPublicUserListings,
  ProductCard,
  type ListingCardItem,
} from '@/features/listings';
import {
  EDUCATION_STAGE_LABELS,
  fetchPublicUserProfile,
  formatMemberSinceAr,
  ProfileAvatar,
  type PublicMemberProfile,
} from '@/features/profile';
import {
  fetchSellerRatingsList,
  type SellerRatingItem,
  type SellerRatingSummary,
} from '@/features/ratings';
import { blockUser, ReportSheetCard, unblockUser } from '@/features/safety';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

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

function formatRatingDateAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${ARABIC_MONTHS[d.getMonth()] ?? ''} ${d.getFullYear()}`;
}

function isRatingEdited(createdAt: string, updatedAt: string): boolean {
  const c = new Date(createdAt).getTime();
  const u = new Date(updatedAt).getTime();
  if (Number.isNaN(c) || Number.isNaN(u)) return false;
  return u - c > 60_000;
}

export default function PublicUserProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const userId = Array.isArray(params.id) ? params.id[0] : params.id;

  const { colors, radii, shadows, spacing } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { user: currentUser } = useAuth();

  const [member, setMember] = useState<PublicMemberProfile | null>(null);
  const [summary, setSummary] = useState<SellerRatingSummary | null>(null);
  const [ratings, setRatings] = useState<SellerRatingItem[]>([]);
  const [listings, setListings] = useState<ListingCardItem[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [isUpdatingBlock, setIsUpdatingBlock] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [safetyError, setSafetyError] = useState<string | null>(null);

  const isOwnProfile = Boolean(
    currentUser?.id && userId && currentUser.id === userId
  );

  const loadProfile = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!userId) {
        setNotFound(true);
        setErrorMessage('رابط الملف الشخصي غير صالح.');
        setIsLoading(false);
        return;
      }

      if (mode === 'initial') {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setErrorMessage(null);
      setNotFound(false);

      try {
        const [profileRes, ratingsRes, listingsRes] = await Promise.all([
          fetchPublicUserProfile(userId),
          fetchSellerRatingsList(userId),
          fetchPublicUserListings(userId),
        ]);

        if (!profileRes.ok || !profileRes.data) {
          setNotFound(Boolean(profileRes.notFound));
          setErrorMessage(
            profileRes.errorMessage ?? 'تعذر تحميل بيانات الملف الشخصي.'
          );
          setMember(null);
          return;
        }

        setMember(profileRes.data);

        if (ratingsRes.ok && ratingsRes.data) {
          setSummary(ratingsRes.data.summary);
          setRatings(ratingsRes.data.items);
        } else {
          setSummary({ sellerId: userId, averageRating: 0, ratingsCount: 0 });
          setRatings([]);
        }

        if (listingsRes.ok) {
          setListings(listingsRes.items);
        } else {
          setListings([]);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [userId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadProfile('initial');
    }, [loadProfile])
  );

  const commentsCount = useMemo(
    () => ratings.filter((r) => Boolean(r.comment && r.comment.trim())).length,
    [ratings]
  );

  const starBreakdown = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of ratings) {
      if (r.rating >= 1 && r.rating <= 5) {
        counts[r.rating] = (counts[r.rating] ?? 0) + 1;
      }
    }
    const total = Math.max(ratings.length, 1);
    return [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: counts[star] ?? 0,
      percent: Math.round(((counts[star] ?? 0) / total) * 100),
    }));
  }, [ratings]);

  const handleConfirmBlock = async () => {
    if (!userId || isUpdatingBlock) return;
    setSafetyError(null);
    setSafetyMessage(null);
    setIsUpdatingBlock(true);
    try {
      const res = await blockUser(userId);
      if (!res.ok) {
        setShowBlockConfirm(false);
        setSafetyError(res.errorMessage ?? 'تعذر حظر المستخدم حاليًا.');
        return;
      }
      setShowBlockConfirm(false);
      setShowActionsMenu(false);
      setMember((prev) => (prev ? { ...prev, isBlockedByMe: true } : prev));
      setListings([]);
      setSafetyMessage('تم حظر هذا المستخدم وإخفاء إعلاناته ومحادثاته.');
    } finally {
      setIsUpdatingBlock(false);
    }
  };

  const handleUnblock = async () => {
    if (!userId || isUpdatingBlock) return;
    setSafetyError(null);
    setSafetyMessage(null);
    setIsUpdatingBlock(true);
    try {
      const res = await unblockUser(userId);
      if (!res.ok) {
        setSafetyError(res.errorMessage ?? 'تعذر إلغاء الحظر حاليًا.');
        return;
      }
      setSafetyMessage('تم إلغاء حظر المستخدم بنجاح.');
      await loadProfile('refresh');
    } finally {
      setIsUpdatingBlock(false);
    }
  };

  const handleOpenListing = (listingId: string) => {
    router.push({
      pathname: ROUTES.listingDetail,
      params: { id: listingId },
    });
  };

  const handleOpenRaterProfile = (raterId: string) => {
    if (!raterId || raterId === userId) return;
    router.push({
      pathname: ROUTES.userProfile,
      params: { id: raterId },
    });
  };

  const stageLabel = member?.educationStage
    ? EDUCATION_STAGE_LABELS[member.educationStage]
    : null;
  const stageSubtitle = [stageLabel, member?.gradeLevel]
    .filter(Boolean)
    .join(' — ');
  const locationDisplay = member?.governorate
    ? member.city
      ? `${member.governorate} — ${member.city}`
      : member.governorate
    : null;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      {/* Top Header */}
      <View
        style={[
          styles.topHeader,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          onPress={() => router.back()}
          style={[
            styles.circleBtn,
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

        <AppText variant="h3" color="textPrimary" style={styles.flex} align="center">
          الملف الشخصي
        </AppText>

        {!isOwnProfile && member ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="خيارات الأمان"
            onPress={() => setShowActionsMenu((prev) => !prev)}
            style={[
              styles.circleBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <MaterialIcons
              name="more-vert"
              size={20}
              color={colors.textPrimary}
            />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {/* Collapsible Safety Menu */}
      {showActionsMenu && !isOwnProfile && member ? (
        <View
          style={[
            styles.safetyMenuBar,
            {
              backgroundColor: colors.surfaceLow,
              borderBottomColor: colors.border,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              gap: spacing.sm,
            },
          ]}
        >
          <Button
            label={showReport ? 'إغلاق البلاغ' : 'إبلاغ عن المستخدم'}
            variant="outline"
            size="sm"
            onPress={() => {
              setShowReport((prev) => !prev);
              setShowActionsMenu(false);
            }}
          />
          {member.isBlockedByMe ? (
            <Button
              label="إلغاء الحظر"
              variant="secondary"
              size="sm"
              loading={isUpdatingBlock}
              disabled={isUpdatingBlock}
              onPress={() => void handleUnblock()}
            />
          ) : (
            <Button
              label="حظر المستخدم"
              variant="danger"
              size="sm"
              loading={isUpdatingBlock}
              disabled={isUpdatingBlock}
              onPress={() => setShowBlockConfirm(true)}
            />
          )}
        </View>
      ) : null}

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: spacing.md,
            paddingBottom: spacing.xxxl,
            maxWidth: contentMaxWidth,
            gap: spacing.lg,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadProfile('refresh')}
            tintColor={colors.primary}
          />
        }
      >
        {safetyError ? <AuthFeedback tone="error" message={safetyError} /> : null}
        {safetyMessage ? (
          <AuthFeedback tone="success" message={safetyMessage} />
        ) : null}

        {showReport && userId && !isOwnProfile ? (
          <ReportSheetCard
            title="الإبلاغ عن المستخدم"
            targetUserId={userId}
            onSuccess={(msg) => {
              setShowReport(false);
              setSafetyMessage(msg);
            }}
            onCancel={() => setShowReport(false)}
          />
        ) : null}

        {isLoading && !member ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ تحميل الملف الشخصي والتقييمات...
              </AppText>
            </View>
          </Card>
        ) : notFound || !member ? (
          <EmptyState
            badgeLabel="الملف الشخصي"
            title="تعذر عرض الملف الشخصي"
            description={
              errorMessage ??
              'لم يتم العثور على هذا المستخدم أو تعذر تحميل بياناته حاليًا.'
            }
            actionLabel="العودة للخلف"
            onActionPress={() => router.back()}
          />
        ) : (
          <>
            {errorMessage ? (
              <AuthFeedback tone="error" message={errorMessage} />
            ) : null}

            {member.isBlockedByMe ? (
              <Card>
                <View style={{ gap: spacing.sm }}>
                  <AuthFeedback
                    tone="warning"
                    message="لقد قمت بحظر هذا المستخدم؛ إعلاناته ومحادثاته مخفية عنك."
                  />
                  <Button
                    label="إلغاء حظر المستخدم"
                    variant="outline"
                    size="sm"
                    loading={isUpdatingBlock}
                    disabled={isUpdatingBlock}
                    onPress={() => void handleUnblock()}
                  />
                </View>
              </Card>
            ) : null}

            {/* Public Member Hero Card */}
            <Card padding="lg">
              <View style={[styles.heroTop, { gap: spacing.md }]}>
                <ProfileAvatar
                  fullName={member.fullName}
                  avatarUrl={member.avatarUrl}
                  size={68}
                />

                <View style={styles.flex}>
                  <View style={[styles.nameRow, { gap: spacing.xs }]}>
                    <AppText variant="h2" color="textPrimary">
                      {member.fullName}
                    </AppText>
                    {isOwnProfile ? (
                      <Badge label="حسابك" tone="primary" />
                    ) : null}
                  </View>

                  {stageSubtitle ? (
                    <AppText variant="bodySmall" color="textSecondary">
                      {stageSubtitle}
                    </AppText>
                  ) : null}

                  {locationDisplay ? (
                    <View style={[styles.inlineMeta, { gap: 3, marginTop: 2 }]}>
                      <MaterialIcons
                        name="location-on"
                        size={14}
                        color={colors.primary}
                      />
                      <AppText variant="caption" color="textMuted">
                        {locationDisplay}
                      </AppText>
                    </View>
                  ) : null}

                  <View style={[styles.inlineMeta, { gap: 4, marginTop: 2 }]}>
                    <MaterialIcons
                      name="calendar-today"
                      size={12}
                      color={colors.textMuted}
                    />
                    <AppText variant="caption" color="textMuted">
                      {formatMemberSinceAr(member.createdAt)}
                    </AppText>
                  </View>
                </View>
              </View>

              {member.bio ? (
                <AppText
                  variant="bodySmall"
                  color="textSecondary"
                  style={{ marginTop: spacing.md }}
                >
                  {member.bio}
                </AppText>
              ) : null}

              <Divider spacingY="md" />

              {/* 3 Real Stats */}
              <View style={styles.statsRow}>
                <View style={styles.statCell}>
                  <View style={[styles.ratingValueRow, { gap: 3 }]}>
                    <MaterialIcons
                      name="star"
                      size={16}
                      color={colors.accent}
                    />
                    <AppText variant="h3" color="textPrimary" style={styles.numText}>
                      {summary && summary.ratingsCount > 0
                        ? summary.averageRating.toFixed(1)
                        : '—'}
                    </AppText>
                  </View>
                  <AppText variant="caption" color="textMuted">
                    {summary?.ratingsCount ?? 0} تقييم
                  </AppText>
                </View>

                <View
                  style={[styles.statDivider, { backgroundColor: colors.border }]}
                />

                <View style={styles.statCell}>
                  <AppText variant="h3" color="textPrimary" style={styles.numText}>
                    {commentsCount}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    تعليق مكتوب
                  </AppText>
                </View>

                <View
                  style={[styles.statDivider, { backgroundColor: colors.border }]}
                />

                <View style={styles.statCell}>
                  <AppText variant="h3" color="textPrimary" style={styles.numText}>
                    {listings.length}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    إعلانات نشطة
                  </AppText>
                </View>
              </View>

              {isOwnProfile ? (
                <View style={{ marginTop: spacing.md }}>
                  <Button
                    label="تعديل الملف الشخصي"
                    variant="outline"
                    size="md"
                    fullWidth
                    onPress={() => router.push(ROUTES.profileEdit)}
                  />
                </View>
              ) : null}
            </Card>

            {/* Section 1: Verified Ratings & People's Comments */}
            <Section
              title={`التقييمات وتعليقات المستخدمين (${summary?.ratingsCount ?? 0})`}
              subtitle="تقييمات وآراء موثقة من عمليات مكتملة داخل بِدَال"
            >
              {ratings.length === 0 ? (
                <EmptyState
                  badgeLabel="التقييمات"
                  title="لا توجد تقييمات لهذا المستخدم بعد"
                  description="ستظهر هنا التقييمات والتعليقات الموثقة من الطلاب بعد إتمام عمليات بيع أو تبادل أو إهداء داخل بِدَال."
                />
              ) : (
                <View style={{ gap: spacing.md }}>
                  {/* Rating Summary & Star Breakdown Card */}
                  <Card padding="lg">
                    <View style={[styles.breakdownWrap, { gap: spacing.lg }]}>
                      <View style={styles.avgColumn}>
                        <AppText
                          variant="display"
                          color="textPrimary"
                          align="center"
                          style={styles.numText}
                        >
                          {(summary?.averageRating ?? 0).toFixed(1)}
                        </AppText>
                        <View style={[styles.starsRow, { gap: 2, marginTop: 4 }]}>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <FontAwesome
                              key={s}
                              name={
                                s <= Math.round(summary?.averageRating ?? 0)
                                  ? 'star'
                                  : 'star-o'
                              }
                              size={14}
                              color={
                                s <= Math.round(summary?.averageRating ?? 0)
                                  ? colors.accent
                                  : colors.textMuted
                              }
                            />
                          ))}
                        </View>
                        <AppText
                          variant="caption"
                          color="textMuted"
                          align="center"
                          style={{ marginTop: 4 }}
                        >
                          {summary?.ratingsCount ?? ratings.length} تقييم موثق
                        </AppText>
                      </View>

                      <View style={[styles.flex, { gap: 6 }]}>
                        {starBreakdown.map((row) => (
                          <View
                            key={row.star}
                            style={[styles.barRow, { gap: spacing.xs }]}
                          >
                            <AppText
                              variant="caption"
                              color="textSecondary"
                              style={styles.barStarLabel}
                            >
                              {row.star} ★
                            </AppText>
                            <View
                              style={[
                                styles.barTrack,
                                {
                                  backgroundColor: colors.surfaceLow,
                                  borderRadius: radii.full,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.barFill,
                                  {
                                    width: `${row.percent}%`,
                                    backgroundColor: colors.accent,
                                    borderRadius: radii.full,
                                  },
                                ]}
                              />
                            </View>
                            <AppText
                              variant="caption"
                              color="textMuted"
                              style={styles.barCountLabel}
                            >
                              {row.count}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  </Card>

                  {/* Individual Rating & Comment Cards */}
                  {ratings.map((item) => {
                    const edited = isRatingEdited(item.createdAt, item.updatedAt);
                    return (
                      <Card key={item.id} padding="md">
                        <View style={[styles.reviewWrap, { gap: spacing.sm }]}>
                          <View style={[styles.reviewHeader, { gap: spacing.sm }]}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`عرض ملف ${item.raterName}`}
                              onPress={() => handleOpenRaterProfile(item.raterId)}
                              style={[styles.raterCluster, { gap: spacing.sm }]}
                            >
                              <ProfileAvatar
                                fullName={item.raterName}
                                avatarUrl={item.raterAvatarUrl}
                                size={40}
                              />
                              <View style={styles.flex}>
                                <AppText
                                  variant="label"
                                  color="textPrimary"
                                  numberOfLines={1}
                                >
                                  {item.raterName}
                                </AppText>
                                <View style={[styles.dateRow, { gap: 6 }]}>
                                  <AppText variant="caption" color="textMuted">
                                    {formatRatingDateAr(item.createdAt)}
                                  </AppText>
                                  {edited ? (
                                    <AppText variant="caption" color="textMuted">
                                      • مُعدّل
                                    </AppText>
                                  ) : null}
                                </View>
                              </View>
                            </Pressable>

                            <View
                              style={[
                                styles.starScorePill,
                                {
                                  backgroundColor: colors.warningSoft,
                                  borderRadius: radii.full,
                                },
                              ]}
                            >
                              <View style={[styles.starsRow, { gap: 2 }]}>
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <FontAwesome
                                    key={s}
                                    name={s <= item.rating ? 'star' : 'star-o'}
                                    size={12}
                                    color={
                                      s <= item.rating
                                        ? colors.accent
                                        : colors.textMuted
                                    }
                                  />
                                ))}
                              </View>
                            </View>
                          </View>

                          <Pressable
                            accessibilityRole="button"
                            onPress={() => handleOpenListing(item.listingId)}
                            style={[styles.listingLinkRow, { gap: 4 }]}
                          >
                            <MaterialIcons
                              name="menu-book"
                              size={14}
                              color={colors.primary}
                            />
                            <AppText
                              variant="caption"
                              color="primary"
                              numberOfLines={1}
                              style={styles.flex}
                            >
                              الإعلان: {item.listingTitle}
                            </AppText>
                          </Pressable>

                          {item.comment ? (
                            <View
                              style={[
                                styles.commentBox,
                                {
                                  backgroundColor: colors.surfaceLow,
                                  borderRadius: radii.md,
                                  padding: spacing.sm + 2,
                                },
                              ]}
                            >
                              <AppText variant="bodySmall" color="textPrimary">
                                {item.comment}
                              </AppText>
                            </View>
                          ) : (
                            <AppText variant="caption" color="textMuted">
                              تقييم بالنجوم بدون تعليق نصي
                            </AppText>
                          )}
                        </View>
                      </Card>
                    );
                  })}
                </View>
              )}
            </Section>

            {/* Section 2: Member Active Listings */}
            <Section title={`الإعلانات النشطة (${listings.length})`}>
              {listings.length === 0 ? (
                <Card>
                  <AppText variant="bodySmall" color="textMuted" align="center">
                    لا توجد إعلانات نشطة لهذا المستخدم حاليًا.
                  </AppText>
                </Card>
              ) : (
                <View style={[styles.gridContainer, { gap: spacing.md }]}>
                  {listings.map((item) => (
                    <View key={item.id} style={styles.gridItem}>
                      <ProductCard
                        listing={item}
                        onPress={handleOpenListing}
                        grid
                      />
                    </View>
                  ))}
                </View>
              )}
            </Section>
          </>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={showBlockConfirm}
        iconName="block"
        destructive
        title="تأكيد حظر المستخدم"
        message={`هل أنت متأكد من حظر ${member?.fullName ?? 'هذا المستخدم'}؟ لن يتمكن من مراسلتك أو رؤية إعلاناتك، وستختفي إعلاناته من عندك.`}
        confirmLabel="حظر المستخدم"
        cancelLabel="إلغاء"
        loading={isUpdatingBlock}
        onConfirm={() => void handleConfirmBlock()}
        onCancel={() => {
          if (!isUpdatingBlock) setShowBlockConfirm(false);
        }}
      />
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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    direction: 'rtl',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 40,
    height: 40,
  },
  safetyMenuBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    borderBottomWidth: 1,
    direction: 'rtl',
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
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  ratingValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  numText: {
    fontVariant: ['tabular-nums'],
  },
  breakdownWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  avgColumn: {
    minWidth: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  barStarLabel: {
    width: 28,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    flex: 1,
    height: 7,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  barCountLabel: {
    width: 20,
    fontVariant: ['tabular-nums'],
  },
  reviewWrap: {
    direction: 'rtl',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  raterCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  starScorePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  listingLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  commentBox: {
    width: '100%',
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
});
