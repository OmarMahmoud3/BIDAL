import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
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
  Section,
} from '@/components';
import { AuthFeedback } from '@/features/auth';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  fetchMyNotifications,
  fetchNotificationPreferences,
  markNotificationRead,
  NOTIFICATION_TYPE_LABELS,
  registerDevicePushToken,
  resolveNotificationNavigationTarget,
  updateNotificationPreferences,
  type NotificationItem,
  type NotificationPreferences,
} from '@/features/notifications';
import { useTheme } from '@/theme';

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();

  const [prefs, setPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setErrorMessage(null);
    const [prefsRes, listRes] = await Promise.all([
      fetchNotificationPreferences(),
      fetchMyNotifications(),
    ]);

    if (prefsRes.ok && prefsRes.data) {
      setPrefs(prefsRes.data);
    }
    if (listRes.ok && listRes.data) {
      setItems(listRes.data);
    } else if (!listRes.ok) {
      setErrorMessage(listRes.errorMessage ?? 'تعذر تحميل الإشعارات.');
    }

    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const handleTogglePref = async (
    key: keyof NotificationPreferences,
    value: boolean
  ) => {
    if (isSavingPrefs) return;
    setErrorMessage(null);
    setStatusMessage(null);
    const prev = prefs;
    const next: NotificationPreferences = { ...prefs, [key]: value };
    setPrefs(next);
    setIsSavingPrefs(true);

    try {
      const res = await updateNotificationPreferences(next);
      if (!res.ok) {
        setPrefs(prev);
        setErrorMessage(res.errorMessage ?? 'تعذر حفظ إعدادات الإشعارات.');
        return;
      }
      setStatusMessage(
        key === 'pushEnabled'
          ? value
            ? 'تم تفعيل الإشعارات بنجاح.'
            : 'تم تعطيل إشعارات الدفع لهذا الحساب.'
          : 'تم تحديث تفضيلات الإشعارات.'
      );
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleRequestDevicePermission = async () => {
    if (isSavingPrefs) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsSavingPrefs(true);
    try {
      const res = await registerDevicePushToken(true);
      if (!res.ok) {
        setErrorMessage(res.errorMessage ?? 'تعذر تسجيل الجهاز للإشعارات.');
        return;
      }
      if (res.data?.registered) {
        setStatusMessage('تم تسجيل هذا الجهاز لاستقبال الإشعارات بنجاح.');
      } else if (res.data?.permissionStatus === 'emulator_not_supported') {
        setStatusMessage('إشعارات الدفع تعمل على الهاتف الفعلي (Development Build).');
      } else {
        setErrorMessage('لم يتم منح إذن الإشعارات من إعدادات الجهاز.');
      }
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      void markNotificationRead(item.id);
    }

    const target = resolveNotificationNavigationTarget(item.data);
    if (target) {
      router.push(target as never);
    }
  };

  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="الإشعارات"
        subtitle="التنبيهات الواردة وإعدادات الإشعارات"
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

      {statusMessage ? (
        <View style={{ marginBottom: spacing.md }}>
          <AuthFeedback tone="success" message={statusMessage} />
        </View>
      ) : null}

      <Section title="إعدادات إشعارات الدفع">
        <Card>
          <View style={[styles.stack, { gap: spacing.sm }]}>
            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <AppText variant="label" color="textPrimary">
                  تفعيل الإشعارات
                </AppText>
                <AppText variant="caption" color="textMuted">
                  تعطيل هذا الخيار يوقف إشعارات الدفع على أجهزتك.
                </AppText>
              </View>
              <Switch
                value={prefs.pushEnabled}
                disabled={isSavingPrefs}
                onValueChange={(v) => void handleTogglePref('pushEnabled', v)}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <Divider spacingY="xs" />

            <View style={styles.toggleRow}>
              <AppText variant="bodySmall" color="textPrimary">
                الرسائل الجديدة (دون عرض النص الخاص على شاشة القفل)
              </AppText>
              <Switch
                value={prefs.newMessageEnabled}
                disabled={isSavingPrefs || !prefs.pushEnabled}
                onValueChange={(v) =>
                  void handleTogglePref('newMessageEnabled', v)
                }
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <View style={styles.toggleRow}>
              <AppText variant="bodySmall" color="textPrimary">
                تحديثات العمليات والإعلانات
              </AppText>
              <Switch
                value={prefs.listingUpdatesEnabled}
                disabled={isSavingPrefs || !prefs.pushEnabled}
                onValueChange={(v) =>
                  void handleTogglePref('listingUpdatesEnabled', v)
                }
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <View style={styles.toggleRow}>
              <AppText variant="bodySmall" color="textPrimary">
                تغيير حالة إعلاناتي
              </AppText>
              <Switch
                value={prefs.listingStatusEnabled}
                disabled={isSavingPrefs || !prefs.pushEnabled}
                onValueChange={(v) =>
                  void handleTogglePref('listingStatusEnabled', v)
                }
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <View style={styles.toggleRow}>
              <AppText variant="bodySmall" color="textPrimary">
                الإشعارات الإدارية الضرورية
              </AppText>
              <Switch
                value={prefs.adminNoticesEnabled}
                disabled={isSavingPrefs || !prefs.pushEnabled}
                onValueChange={(v) =>
                  void handleTogglePref('adminNoticesEnabled', v)
                }
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            <Button
              label="تحديث إذن وتسجيل هذا الجهاز"
              variant="outline"
              size="sm"
              fullWidth
              loading={isSavingPrefs}
              disabled={isSavingPrefs || !prefs.pushEnabled}
              onPress={() => void handleRequestDevicePermission()}
            />
          </View>
        </Card>
      </Section>

      <Section title={`سجل الإشعارات (${items.length})`}>
        {isLoading ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <AppText variant="bodySmall" color="textMuted">
                جارٍ تحميل الإشعارات...
              </AppText>
            </View>
          </Card>
        ) : items.length === 0 ? (
          <EmptyState
            badgeLabel="الإشعارات"
            title="لا توجد إشعارات بعد"
            description="ستظهر هنا تنبيهات الرسائل الجديدة وتحديثات إعلاناتك."
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => void handleOpenNotification(item)}
              >
                <Card>
                  <View style={[styles.stack, { gap: spacing.xs }]}>
                    <View style={styles.toggleRow}>
                      <Badge
                        label={NOTIFICATION_TYPE_LABELS[item.type]}
                        tone={item.isRead ? 'neutral' : 'primary'}
                      />
                      {!item.isRead ? (
                        <AppText variant="caption" color="primary">
                          جديد
                        </AppText>
                      ) : null}
                    </View>
                    <AppText variant="label" color="textPrimary">
                      {item.title}
                    </AppText>
                    <AppText variant="bodySmall" color="textSecondary">
                      {item.body}
                    </AppText>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
      </Section>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    direction: 'rtl',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
});
