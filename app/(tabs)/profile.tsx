import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  Divider,
  EmptyState,
  ScreenHeader,
  Section,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import {
  deleteOwnListing,
  updateOwnListingStatus,
} from '@/features/listings';
import {
  AVATAR_LIMITS,
  EDUCATION_STAGE_LABELS,
  formatMemberSinceAr,
  ProfileAvatar,
  ProfileListingCard,
  uploadCurrentUserAvatar,
  useProfileData,
  type EducationStage,
  type ProfileListingSummary,
} from '@/features/profile';
import { SellerRatingsSection } from '@/features/ratings';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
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

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [managingListingId, setManagingListingId] = useState<string | null>(
    null
  );

  const uploadingRef = useRef(false);
  const signingOutRef = useRef(false);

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

  // Refresh profile & listings whenever user returns from Edit Profile
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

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

  const handleSignOut = async () => {
    if (signingOutRef.current) return;

    setActionError(null);
    signingOutRef.current = true;
    setIsSigningOut(true);

    try {
      const result = await signOut();
      if (!result.ok) {
        setActionError(
          result.errorMessage ?? 'تعذر تسجيل الخروج. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      signingOutRef.current = false;
      setIsSigningOut(false);
    }
  };

  const locationDisplay = profile?.governorate
    ? profile.city
      ? `${profile.governorate} - ${profile.city}`
      : profile.governorate
    : 'لم يتم تحديد المحافظة بعد';

  const stageLabel =
    profile?.education_stage &&
    profile.education_stage in EDUCATION_STAGE_LABELS
      ? EDUCATION_STAGE_LABELS[profile.education_stage as EducationStage]
      : null;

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
            refreshing={isRefreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
          />
        }
      >
        <ScreenHeader
          title="حسابي"
          subtitle="ملفك الشخصي العام وإعلاناتك"
          trailing={
            <Button
              label="تعديل الملف"
              variant="secondary"
              size="sm"
              disabled={isLoading || isUploadingAvatar || isSigningOut}
              onPress={() => router.push(ROUTES.profileEdit)}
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

        {errorMessage ? (
          <View style={{ marginBottom: spacing.md, gap: spacing.sm }}>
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
            <Section>
              <Card>
                <View style={[styles.profileHeader, { gap: spacing.md }]}>
                  <View style={[styles.avatarColumn, { gap: spacing.xs }]}>
                    <ProfileAvatar
                      fullName={profile?.full_name}
                      avatarUrl={profile?.avatar_url}
                      size={84}
                      uploading={isUploadingAvatar}
                    />
                    <Button
                      label="تغيير الصورة"
                      variant="ghost"
                      size="sm"
                      disabled={isUploadingAvatar || isSigningOut}
                      onPress={() => void handlePickAvatar()}
                    />
                  </View>

                  <View style={[styles.identityInfo, { gap: spacing.xs }]}>
                    <AppText variant="h2" color="textPrimary">
                      {profile?.full_name ?? 'طالب بِدَال'}
                    </AppText>

                    <AppText variant="bodySmall" color="textSecondary">
                      {locationDisplay}
                    </AppText>

                    <AppText variant="caption" color="textMuted">
                      {formatMemberSinceAr(profile?.created_at)}
                    </AppText>

                    {stageLabel || profile?.grade_level ? (
                      <View style={[styles.tagsRow, { gap: spacing.xs, marginTop: spacing.xs }]}>
                        {stageLabel ? (
                          <Badge label={stageLabel} tone="primary" />
                        ) : null}
                        {profile?.grade_level ? (
                          <Badge label={profile.grade_level} tone="neutral" />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </View>

                {profile?.school_name ? (
                  <>
                    <Divider spacingY="md" />
                    <AppText variant="caption" color="textMuted">
                      المدرسة / المؤسسة التعليمية
                    </AppText>
                    <AppText variant="bodySmall" color="textPrimary">
                      {profile.school_name}
                    </AppText>
                  </>
                ) : null}

                {profile?.bio ? (
                  <>
                    <Divider spacingY="md" />
                    <AppText variant="caption" color="textMuted">
                      نبذة عني
                    </AppText>
                    <AppText variant="bodySmall" color="textSecondary">
                      {profile.bio}
                    </AppText>
                  </>
                ) : null}

                <Divider spacingY="md" />

                <AppText variant="caption" color="textMuted">
                  الخصوصية: يتم عرض المحافظة والمنطقة العامة فقط. يُسمح بصور JPG/PNG/WebP بحد أقصى {AVATAR_LIMITS.maxMegabytesLabel}.
                </AppText>
              </Card>
            </Section>

            <Section
              title={`إعلاناتي (${listings.length})`}
              subtitle="الكتب والأدوات الدراسية المرتبطة بحسابك"
            >
              {isLoading ? (
                <Card>
                  <View style={[styles.loadingBox, { gap: spacing.sm }]}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <AppText variant="bodySmall" color="textMuted" align="center">
                      جارٍ تحميل إعلاناتك...
                    </AppText>
                  </View>
                </Card>
              ) : listings.length === 0 ? (
                <EmptyState
                  badgeLabel="إعلاناتي"
                  title="لا توجد إعلانات بعد"
                  description="عندما تضيف كتبًا أو أدوات دراسية للتبادل أو البيع أو الإهداء ستظهر هنا."
                />
              ) : (
                <View style={{ gap: spacing.md }}>
                  {listings.map((item) => (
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
            </Section>

            <SellerRatingsSection sellerId={profile?.id} />

            <Section>
              <View style={{ gap: spacing.sm }}>
                <Button
                  label="الإشعارات وإعداداتها"
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={isSigningOut || isUploadingAvatar}
                  onPress={() => router.push(ROUTES.notifications)}
                />
                <Button
                  label="المستخدمون المحظورون"
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={isSigningOut || isUploadingAvatar}
                  onPress={() => router.push(ROUTES.blockedUsers)}
                />
                <Button
                  label="تسجيل الخروج"
                  variant="danger"
                  size="md"
                  fullWidth
                  loading={isSigningOut}
                  disabled={isSigningOut || isUploadingAvatar}
                  onPress={() => void handleSignOut()}
                />
              </View>
            </Section>
          </>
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
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    direction: 'rtl',
  },
  avatarColumn: {
    alignItems: 'center',
  },
  identityInfo: {
    flex: 1,
    direction: 'rtl',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
});
