import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import {
  AppText,
  Button,
  Card,
  Divider,
  EmptyState,
  ScreenContainer,
  Section,
} from '@/components';
import { AuthFeedback } from '@/features/auth';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  fetchMyNotifications,
  fetchNotificationPreferences,
  markNotificationRead,
  registerDevicePushToken,
  resolveNotificationNavigationTarget,
  updateNotificationPreferences,
  type NotificationItem,
  type NotificationPreferences,
  type NotificationType,
} from '@/features/notifications';
import { useTheme } from '@/theme';

function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors, radii, shadows, spacing } = useTheme();

  const [prefs, setPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES
  );
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [showPrefs, setShowPrefs] = useState(false);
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

  const handleMarkAllRead = async () => {
    const unread = items.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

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

  const { todayItems, earlierItems } = useMemo(() => {
    const today: NotificationItem[] = [];
    const earlier: NotificationItem[] = [];
    for (const item of items) {
      if (isToday(item.createdAt)) today.push(item);
      else earlier.push(item);
    }
    return { todayItems: today, earlierItems: earlier };
  }, [items]);

  const getTypeIconMeta = (type: NotificationType) => {
    switch (type) {
      case 'new_message':
        return {
          name: 'chat-bubble-outline' as const,
          bg: colors.primarySoft,
          fg: colors.primary,
        };
      case 'listing_update':
        return {
          name: 'swap-horiz' as const,
          bg: colors.accentSoft,
          fg: colors.accentDark,
        };
      case 'listing_status_change':
        return {
          name: 'check-circle-outline' as const,
          bg: colors.successSoft,
          fg: colors.success,
        };
      default:
        return {
          name: 'verified-user' as const,
          bg: colors.infoSoft,
          fg: colors.info,
        };
    }
  };

  const renderNotifCard = (item: NotificationItem) => {
    const icon = getTypeIconMeta(item.type);
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        onPress={() => void handleOpenNotification(item)}
        style={[
          styles.notifCard,
          shadows.sm,
          {
            backgroundColor: colors.surface,
            borderColor: item.isRead ? colors.border : colors.borderStrong,
            borderRadius: radii.lg,
            padding: spacing.md,
            gap: spacing.md,
          },
        ]}
      >
        <View
          style={[styles.iconCircle, { backgroundColor: icon.bg }]}
        >
          <MaterialIcons name={icon.name} size={20} color={icon.fg} />
        </View>

        <View style={[styles.flex, { gap: 3 }]}>
          <AppText variant="label" color="textPrimary">
            {item.title}
          </AppText>
          <AppText variant="bodySmall" color="textSecondary">
            {item.body}
          </AppText>
        </View>

        {!item.isRead ? (
          <View
            style={[styles.unreadDot, { backgroundColor: colors.accentDark }]}
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <ScreenContainer scrollable>
      {/* Stitch _6 Header: Back + Title + Mark All Read */}
      <View style={[styles.headerRow, { marginBottom: spacing.md }]}>
        <View style={[styles.titleCluster, { gap: spacing.sm }]}>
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
            الإشعارات
          </AppText>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => void handleMarkAllRead()}
          style={[styles.markAllBtn, { gap: 4 }]}
        >
          <MaterialIcons name="done-all" size={16} color={colors.primary} />
          <AppText variant="caption" color="primary" style={styles.boldText}>
            تحديد كمقروء
          </AppText>
        </Pressable>
      </View>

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

      {/* Notification List Grouped (Today / Earlier) */}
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
        <View style={{ gap: spacing.lg }}>
          {todayItems.length > 0 ? (
            <Section title="اليوم">
              <View style={{ gap: spacing.sm }}>
                {todayItems.map(renderNotifCard)}
              </View>
            </Section>
          ) : null}

          {earlierItems.length > 0 ? (
            <Section title="سابقًا">
              <View style={{ gap: spacing.sm }}>
                {earlierItems.map(renderNotifCard)}
              </View>
            </Section>
          ) : null}
        </View>
      )}

      {/* Collapsible Push Notification Preferences */}
      <View style={{ marginTop: spacing.lg }}>
        <Button
          label={showPrefs ? 'إخفاء إعدادات الإشعارات' : 'إعدادات إشعارات الدفع'}
          variant="outline"
          size="md"
          fullWidth
          onPress={() => setShowPrefs((prev) => !prev)}
        />

        {showPrefs ? (
          <Card style={{ marginTop: spacing.sm }}>
            <View style={[styles.stack, { gap: spacing.sm }]}>
              <View style={styles.toggleRow}>
                <View style={styles.flex}>
                  <AppText variant="label" color="textPrimary">
                    تفعيل إشعارات الدفع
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
                  الرسائل الجديدة (خصوصية شاشة القفل محمية)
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
                variant="secondary"
                size="sm"
                fullWidth
                loading={isSavingPrefs}
                disabled={isSavingPrefs || !prefs.pushEnabled}
                onPress={() => void handleRequestDevicePermission()}
              />
            </View>
          </Card>
        ) : null}
      </View>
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
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  titleCluster: {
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
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  boldText: {
    fontWeight: '600',
  },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    direction: 'rtl',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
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
