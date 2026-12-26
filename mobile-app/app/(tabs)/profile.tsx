import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import {
  deleteOwnListing,
  updateOwnListingStatus,
} from '@/features/listings';
import {
  EDUCATION_STAGE_LABELS,
  ProfileAvatar,
  ProfileListingCard,
  uploadCurrentUserAvatar,
  useProfileData,
  type EducationStage,
  type ProfileListingSummary,
} from '@/features/profile';
import {
  fetchSellerRatingSummary,
  SellerRatingsSection,
  type SellerRatingSummary,
} from '@/features/ratings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

type ListingStatusTab = 'active' | 'paused' | 'completed' | 'rejected';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, radii, shadows, spacing } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();
  const { refreshProfile, signOut } = useAuth();
  const {
    profile,
    listings,
    isLoading,
    isRefreshing,
    errorMessage,
    reload,
    refresh,
  } = useProfileData();

  const [ratingSummary, setRatingSummary] =
    useState<SellerRatingSummary | null>(null);
  const [statusTab, setStatusTab] = useState<ListingStatusTab>('active');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [managingListingId, setManagingListingId] = useState<string | null>(
    null
  );
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const uploadingRef = useRef(false);

  const handleConfirmSignOut = async () => {
    if (isSigningOut) return;
    setActionError(null);
    setIsSigningOut(true);
    try {
      const res = await signOut();
      if (!res.ok) {
        setShowSignOutConfirm(false);
        setActionError(res.errorMessage ?? 'تعذر تسجيل الخروج حاليًا.');
      }
    } finally {
      setIsSigningOut(false);
    }
  };

  const loadSummary = useCallback(async (userId: string | undefined) => {
    if (!userId) return;
    const res = await fetchSellerRatingSummary(userId);
    if (res.ok && res.data) {
      setRatingSummary(res.data);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadSummary(profile?.id);
    }, [refresh, loadSummary, profile?.id])
  );

  const runListingAction = async (
    listingId: string,
    fn: () => Promise<{ ok: boolean; errorMessage?: string }>,
    successMsg: string
  ) => {
    setActionError(null);
    setActionSuccess(null);
    setManagingListingId(listingId);
    try {
      const res = await fn();
      if (!res.ok) {
        setActionError(res.errorMessage ?? 'تعذر تنفيذ العملية.');
        return;
      }
      await refresh();
      setActionSuccess(successMsg);
    } finally {
      setManagingListingId(null);
    }
  };

  const confirmListingStatus = (
    item: ProfileListingSummary,
    nextStatus: 'active' | 'paused' | 'sold',
    title: string,
    message: string,
    successMsg: string
  ) => {
    Alert.alert(title, message, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تأكيد',
        onPress: () =>
          void runListingAction(
            item.id,
            () => updateOwnListingStatus(item.id, nextStatus),
            successMsg
          ),
      },
    ]);
  };

  const confirmDeleteListing = (item: ProfileListingSummary) => {
    Alert.alert(
      'حذف الإعلان نهائيًا',
      `هل أنت متأكد من حذف "${item.title}"؟ لا يمكن التراجع عن هذه العملية.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: () =>
            void runListingAction(
              item.id,
              () => deleteOwnListing(item.id),
              'تم حذف الإعلان وصوره بنجاح.'
            ),
        },
      ]
    );
  };

  const handlePickAvatar = async () => {
    if (uploadingRef.current) return;
    setActionError(null);
    setActionSuccess(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setActionError(
        'يرجى السماح بالوصول إلى مكتبة الصور لاختيار صورتك الشخصية.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    const picked = result.assets[0];
    uploadingRef.current = true;
    setIsUploadingAvatar(true);

    try {
      const uploadRes = await uploadCurrentUserAvatar(
        {
          uri: picked.uri,
          mimeType: picked.mimeType,
          fileSize: picked.fileSize,
          fileName: picked.fileName,
        },
        profile?.avatar_url
      );

      if (!uploadRes.ok) {
        setActionError(
          uploadRes.errorMessage ?? 'تعذر تحديث الصورة الشخصية.'
        );
        return;
      }

      await Promise.all([refreshProfile(), refresh()]);
      setActionSuccess('تم تحديث صورتك الشخصية بنجاح.');
    } finally {
      uploadingRef.current = false;
      setIsUploadingAvatar(false);
    }
  };

  const counts = useMemo(() => {
    const active = listings.filter(
      (l) => l.status === 'active' || l.status === 'reserved'
    ).length;
    const paused = listings.filter((l) => l.status === 'paused').length;
    const completed = listings.filter(
      (l) => l.status === 'sold' || l.status === 'completed'
    ).length;
    const rejected = listings.filter((l) => l.status === 'rejected').length;
    return { active, paused, completed, rejected };
  }, [listings]);

  const filteredListings = useMemo(() => {
    return listings.filter((l) => {
      if (statusTab === 'active') {
        return l.status === 'active' || l.status === 'reserved';
      }
      if (statusTab === 'paused') return l.status === 'paused';
      if (statusTab === 'completed') {
        return l.status === 'sold' || l.status === 'completed';
      }
      return l.status === 'rejected';
    });
  }, [listings, statusTab]);

  const locationDisplay = profile?.governorate
    ? profile.city
      ? `${profile.governorate} — ${profile.city}`
      : profile.governorate
    : 'لم يتم تحديد المحافظة بعد';

  const stageLabel =
    profile?.education_stage &&
    profile.education_stage in EDUCATION_STAGE_LABELS
      ? EDUCATION_STAGE_LABELS[profile.education_stage as EducationStage]
      : null;

  const stageSubtitle = [stageLabel, profile?.grade_level]
    .filter(Boolean)
    .join(' — ');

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
            gap: spacing.lg,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void refresh();
              void loadSummary(profile?.id);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Stitch _10 Header: Title + Settings Circle Button */}
        <View style={styles.headerRow}>
          <AppText variant="h1" color="textPrimary">
            حسابي
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إعدادات الخصوصية والمحظورين"
            onPress={() => router.push(ROUTES.blockedUsers)}
            style={[
              styles.circleIconBtn,
              shadows.sm,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <MaterialIcons
              name="settings"
              size={22}
              color={colors.textPrimary}
            />
          </Pressable>
        </View>

        {actionError ? <AuthFeedback tone="error" message={actionError} /> : null}
        {actionSuccess ? (
          <AuthFeedback tone="success" message={actionSuccess} />
        ) : null}

        {errorMessage ? (
          <View style={{ gap: spacing.sm }}>
            <AuthFeedback tone="error" message={errorMessage} />
            <Button
              label="إعادة المحاولة"
              variant="outline"
              size="sm"
              onPress={() => void reload()}
            />
          </View>
        ) : null}

        {isLoading && !profile ? (
          <Card>
            <View style={[styles.loadingBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ تحميل بيانات الملف الشخصي...
              </AppText>
            </View>
          </Card>
        ) : (
          <>
            {/* Stitch _10 Profile Hero Card with 3 Real Stats */}
            <Card padding="lg">
              <View style={[styles.profileTop, { gap: spacing.md }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تغيير الصورة الشخصية"
                  disabled={isUploadingAvatar}
                  onPress={() => void handlePickAvatar()}
                >
                  <ProfileAvatar
                    fullName={profile?.full_name}
                    avatarUrl={profile?.avatar_url}
                    size={68}
                    uploading={isUploadingAvatar}
                  />
                </Pressable>

                <View style={styles.flex}>
                  <AppText variant="h2" color="textPrimary">
                    {profile?.full_name ?? 'طالب بِدَال'}
                  </AppText>
                  {stageSubtitle ? (
                    <AppText variant="bodySmall" color="textSecondary">
                      {stageSubtitle}
                    </AppText>
                  ) : null}
                  <View style={[styles.locationRow, { gap: 3, marginTop: 2 }]}>
                    <MaterialIcons
                      name="location-on"
                      size={14}
                      color={colors.primary}
                    />
                    <AppText variant="caption" color="textMuted">
                      {locationDisplay}
                    </AppText>
                  </View>
                </View>
              </View>

              {profile?.bio ? (
                <AppText
                  variant="bodySmall"
                  color="textSecondary"
                  style={{ marginTop: spacing.md }}
                >
                  {profile.bio}
                </AppText>
              ) : null}

              <Divider spacingY="md" />

              {/* 3-Column Real Stats Row */}
              <View style={styles.statsRow}>
                <View style={styles.statCell}>
                  <View style={[styles.ratingValueRow, { gap: 3 }]}>
                    <MaterialIcons
                      name="star"
                      size={16}
                      color={colors.accent}
                    />
                    <AppText variant="h3" color="textPrimary" style={styles.numText}>
                      {ratingSummary && ratingSummary.ratingsCount > 0
                        ? ratingSummary.averageRating.toFixed(1)
                        : '—'}
                    </AppText>
                  </View>
                  <AppText variant="caption" color="textMuted">
                    {ratingSummary?.ratingsCount ?? 0} تقييم
                  </AppText>
                </View>

                <View
                  style={[styles.statDivider, { backgroundColor: colors.border }]}
                />

                <View style={styles.statCell}>
                  <AppText variant="h3" color="textPrimary" style={styles.numText}>
                    {counts.completed}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    عملية مكتملة
                  </AppText>
                </View>

                <View
                  style={[styles.statDivider, { backgroundColor: colors.border }]}
                />

                <View style={styles.statCell}>
                  <AppText variant="h3" color="textPrimary" style={styles.numText}>
                    {counts.active}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    إعلانات نشطة
                  </AppText>
                </View>
              </View>

              <View style={{ marginTop: spacing.md }}>
                <Button
                  label="تعديل الملف الشخصي"
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={isUploadingAvatar}
                  onPress={() => router.push(ROUTES.profileEdit)}
                />
              </View>
            </Card>

            {/* Stitch _10 2-Column Quick Access Cards */}
            <View style={[styles.quickCardsRow, { gap: spacing.sm }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(ROUTES.favorites)}
                style={[
                  styles.quickCard,
                  shadows.sm,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    padding: spacing.md,
                  },
                ]}
              >
                <View
                  style={[
                    styles.quickIconCircle,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <MaterialIcons
                    name="favorite-border"
                    size={20}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="label" color="textPrimary">
                    المفضلة
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    العناصر المحفوظة
                  </AppText>
                </View>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(ROUTES.notifications)}
                style={[
                  styles.quickCard,
                  shadows.sm,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    padding: spacing.md,
                  },
                ]}
              >
                <View
                  style={[
                    styles.quickIconCircle,
                    { backgroundColor: colors.surfaceLow },
                  ]}
                >
                  <MaterialIcons
                    name="notifications-none"
                    size={20}
                    color={colors.textPrimary}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="label" color="textPrimary">
                    الإشعارات
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    التنبيهات والإعدادات
                  </AppText>
                </View>
              </Pressable>
            </View>

            {/* Stitch _10 My Listings Management with Status Filter Pills */}
            <View style={{ gap: spacing.md }}>
              <View style={styles.sectionHeaderRow}>
                <AppText variant="h2" color="textPrimary">
                  إدارة إعلاناتي
                </AppText>
                <Pressable onPress={() => router.push(ROUTES.listingCreate)}>
                  <AppText variant="bodySmall" color="primary" style={styles.boldText}>
                    + إعلان جديد
                  </AppText>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipsScroll}
                contentContainerStyle={[styles.chipsRow, { gap: spacing.xs }]}
              >
                {(
                  [
                    { key: 'active', label: `نشطة (${counts.active})` },
                    { key: 'paused', label: `متوقفة (${counts.paused})` },
                    { key: 'completed', label: `مكتملة (${counts.completed})` },
                    { key: 'rejected', label: `مرفوضة (${counts.rejected})` },
                  ] as const
                ).map((tab) => {
                  const selected = statusTab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      accessibilityRole="button"
                      onPress={() => setStatusTab(tab.key)}
                      style={[
                        styles.chipPill,
                        {
                          backgroundColor: selected
                            ? colors.primary
                            : colors.surface,
                          borderColor: selected
                            ? colors.primary
                            : colors.border,
                          borderRadius: radii.full,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        color={selected ? 'textInverse' : 'textSecondary'}
                        style={styles.boldText}
                      >
                        {tab.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {filteredListings.length === 0 ? (
                <EmptyState
                  badgeLabel="إعلاناتي"
                  title="لا توجد إعلانات في هذا القسم"
                  description="يمكنك نشر إعلان جديد أو التبديل بين حالات إعلاناتك أعلاه."
                />
              ) : (
                <View style={{ gap: spacing.md }}>
                  {filteredListings.map((item) => (
                    <ProfileListingCard
                      key={item.id}
                      listing={item}
                      busy={managingListingId === item.id}
                      onEdit={(id) =>
                        router.push({
                          pathname: ROUTES.listingEdit,
                          params: { id },
                        })
                      }
                      onPause={(l) =>
                        confirmListingStatus(
                          l,
                          'paused',
                          'إيقاف الإعلان مؤقتًا',
                          'لن يظهر الإعلان في نتائج البحث أو الإعلانات النشطة حتى تعيد تفعيله.',
                          'تم إيقاف الإعلان مؤقتًا.'
                        )
                      }
                      onReactivate={(l) =>
                        confirmListingStatus(
                          l,
                          'active',
                          'إعادة تفعيل الإعلان',
                          'سيعود الإعلان للظهور كإعلان نشط ومتاح للطلاب.',
                          'تمت إعادة تفعيل الإعلان بنجاح.'
                        )
                      }
                      onMarkSold={(l) =>
                        confirmListingStatus(
                          l,
                          'sold',
                          'تحديد الإعلان كمُباع',
                          'سيتم إغلاق الإعلان ولن يظهر كإعلان متاح ولا يمكن إعادة تفعيله لاحقًا.',
                          'تم تحديث حالة الإعلان إلى تم البيع.'
                        )
                      }
                      onDelete={confirmDeleteListing}
                    />
                  ))}
                </View>
              )}
            </View>

            {/* Verified Seller Ratings Section */}
            <SellerRatingsSection sellerId={profile?.id} />

            {/* Sign Out Button with Confirmation Popup */}
            <Card padding="md">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="تسجيل الخروج"
                disabled={isSigningOut}
                onPress={() => setShowSignOutConfirm(true)}
                style={styles.signOutRow}
              >
                <MaterialIcons name="logout" size={20} color={colors.error} />
                <AppText variant="label" color="error" style={styles.flex}>
                  تسجيل الخروج
                </AppText>
                <MaterialIcons
                  name="chevron-left"
                  size={20}
                  color={colors.error}
                />
              </Pressable>
            </Card>
          </>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={showSignOutConfirm}
        iconName="logout"
        destructive
        title="تأكيد تسجيل الخروج"
        message="هل أنت متأكد من رغبتك في تسجيل الخروج من حسابك في بِدَال؟ يمكنك تسجيل الدخول مجددًا في أي وقت."
        confirmLabel="تسجيل الخروج"
        cancelLabel="إلغاء"
        loading={isSigningOut}
        onConfirm={() => void handleConfirmSignOut()}
        onCancel={() => {
          if (!isSigningOut) setShowSignOutConfirm(false);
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
  circleIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  locationRow: {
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
  quickCardsRow: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  quickCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    direction: 'rtl',
  },
  quickIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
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
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  boldText: {
    fontWeight: '600',
  },
  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    direction: 'rtl',
  },
});
