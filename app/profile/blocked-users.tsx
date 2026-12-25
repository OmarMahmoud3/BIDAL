import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { AuthFeedback } from '@/features/auth';
import { ProfileAvatar } from '@/features/profile';
import {
  fetchBlockedUsers,
  unblockUser,
  type BlockedUserEntry,
} from '@/features/safety';
import { useTheme } from '@/theme';

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();

  const [entries, setEntries] = useState<BlockedUserEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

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

  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="المستخدمون المحظورون"
        subtitle="إدارة الحسابات المحظورة وإلغاء الحظر عند الرغبة"
        trailing={
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
          />
        }
      />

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
                  size={48}
                />
                <View style={styles.info}>
                  <AppText variant="label" color="textPrimary">
                    {item.fullName}
                  </AppText>
                  <Badge label="محظور" tone="error" />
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
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
    gap: 4,
    direction: 'rtl',
  },
});
