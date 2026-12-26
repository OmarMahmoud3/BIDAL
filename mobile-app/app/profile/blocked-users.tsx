import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  ScreenContainer,
  Section,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import { ProfileAvatar } from '@/features/profile';
import {
  fetchBlockedUsers,
  unblockUser,
  type BlockedUserEntry,
} from '@/features/safety';
import { useTheme } from '@/theme';

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { colors, shadows, spacing } = useTheme();
  const { signOut } = useAuth();

  const [entries, setEntries] = useState<BlockedUserEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const loadBlocked = useCallback(async () => {
    setErrorMessage(null);
    const res = await fetchBlockedUsers();
    if (res.ok && res.data) {
      setEntries(res.data);
    } else {
      setErrorMessage(res.errorMessage ?? 'تعذر تحميل قائمة المحظورين.');
    }
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadBlocked();
    }, [loadBlocked])
  );

  const handleUnblock = async (blockedId: string) => {
    if (unblockingId) return;
    setErrorMessage(null);
    setActionMessage(null);
    setUnblockingId(blockedId);

    try {
      const res = await unblockUser(blockedId);
      if (!res.ok) {
        setErrorMessage(res.errorMessage ?? 'تعذر إلغاء الحظر.');
        return;
      }
      setEntries((prev) => prev.filter((e) => e.blockedId !== blockedId));
      setActionMessage('تم إلغاء حظر المستخدم بنجاح.');
    } finally {
      setUnblockingId(null);
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      const res = await signOut();
      if (!res.ok) {
        setShowSignOutConfirm(false);
        setErrorMessage(res.errorMessage ?? 'تعذر تسجيل الخروج.');
      }
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <ScreenContainer scrollable>
      {/* Stitch _7 Header */}
      <View style={[styles.headerRow, { marginBottom: spacing.lg, gap: spacing.sm }]}>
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
          الخصوصية والمحظورون
        </AppText>
      </View>

      {errorMessage ? (
        <View style={{ marginBottom: spacing.md }}>
          <AuthFeedback tone="error" message={errorMessage} />
        </View>
      ) : null}

      {actionMessage ? (
        <View style={{ marginBottom: spacing.md }}>
          <AuthFeedback tone="success" message={actionMessage} />
        </View>
      ) : null}

      {/* Stitch _7 Privacy & Safety Summary Card (Real Built-in Guarantees Only) */}
      <Section title="الخصوصية والأمان">
        <Card>
          <View style={[styles.stack, { gap: spacing.sm }]}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <AppText variant="label" color="textPrimary">
                  إظهار المنطقة العامة فقط
                </AppText>
                <AppText variant="caption" color="textMuted">
                  يظهر المحافظة أو المنطقة العامة فقط دون أي عنوان تفصيلي أو رقم هاتف.
                </AppText>
              </View>
              <Badge label="مُفعّل دائمًا" tone="success" />
            </View>

            <Divider spacingY="xs" />

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(ROUTES.notifications)}
              style={styles.rowBetween}
            >
              <View style={styles.flex}>
                <AppText variant="label" color="textPrimary">
                  إعدادات الإشعارات والرسائل
                </AppText>
                <AppText variant="caption" color="textMuted">
                  إدارة إشعارات الدفع وتخصيص التنبيهات
                </AppText>
              </View>
              <MaterialIcons
                name="chevron-left"
                size={22}
                color={colors.textMuted}
              />
            </Pressable>
          </View>
        </Card>
      </Section>

      {/* Stitch _7 Blocked Users Section */}
      <Section
        title={`المستخدمون المحظورون (${entries.length})`}
      >
        {isLoading ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ تحميل قائمة المحظورين...
              </AppText>
            </View>
          </Card>
        ) : entries.length === 0 ? (
          <EmptyState
            badgeLabel="الحظر"
            title="لا يوجد مستخدمون محظورون"
            description="المستخدمون الذين تقوم بحظرهم لن يتمكنوا من مراسلتك أو رؤية إعلاناتك."
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {entries.map((item) => (
              <Card key={item.blockedId} padding="md">
                <View style={[styles.row, { gap: spacing.md }]}>
                  <ProfileAvatar
                    fullName={item.fullName}
                    avatarUrl={item.avatarUrl}
                    size={46}
                  />
                  <View style={styles.info}>
                    <AppText variant="label" color="textPrimary">
                      {item.fullName}
                    </AppText>
                    <AppText variant="caption" color="textMuted">
                      حساب محظور
                    </AppText>
                  </View>
                  <Button
                    label="إلغاء الحظر"
                    variant="outline"
                    size="sm"
                    loading={unblockingId === item.blockedId}
                    disabled={Boolean(unblockingId)}
                    onPress={() => void handleUnblock(item.blockedId)}
                  />
                </View>
              </Card>
            ))}
          </View>
        )}
      </Section>

      {/* Stitch _7 Help & Account Card */}
      <Section title="المساعدة والحساب">
        <Card>
          <View style={[styles.stack, { gap: spacing.sm }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Alert.alert(
                  'إرشادات الأمان والتسليم',
                  'اتفق دائمًا على المعاينة والتسليم في مكان عام داخل المدرسة أو الجامعة أو محطة مترو، ولا تشارك بياناتك الشخصية أو المالية.'
                )
              }
              style={styles.menuRow}
            >
              <MaterialIcons
                name="verified-user"
                size={20}
                color={colors.primary}
              />
              <AppText variant="label" color="textPrimary" style={styles.flex}>
                إرشادات الأمان والتسليم
              </AppText>
              <MaterialIcons
                name="chevron-left"
                size={20}
                color={colors.textMuted}
              />
            </Pressable>

            <Divider spacingY="xs" />

            <Pressable
              accessibilityRole="button"
              disabled={isSigningOut}
              onPress={() => setShowSignOutConfirm(true)}
              style={styles.menuRow}
            >
              <MaterialIcons name="logout" size={20} color={colors.error} />
              <AppText variant="label" color="error" style={styles.flex}>
                {isSigningOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج'}
              </AppText>
            </Pressable>
          </View>
        </Card>
      </Section>

      <ConfirmDialog
        visible={showSignOutConfirm}
        iconName="logout"
        destructive
        title="تأكيد تسجيل الخروج"
        message="هل أنت متأكد من رغبتك في تسجيل الخروج من حسابك في بِدَال؟ يمكنك تسجيل الدخول مجددًا في أي وقت."
        confirmLabel="تسجيل الخروج"
        cancelLabel="إلغاء"
        loading={isSigningOut}
        onConfirm={() => void handleSignOut()}
        onCancel={() => {
          if (!isSigningOut) setShowSignOutConfirm(false);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerRow: {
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
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    direction: 'rtl',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  info: {
    flex: 1,
    gap: 2,
    direction: 'rtl',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    direction: 'rtl',
  },
});
