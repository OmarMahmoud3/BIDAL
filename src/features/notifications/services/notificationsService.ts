import Constants from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { ROUTES } from '@/constants';
import { supabase } from '@/services/supabase';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationItem,
  type NotificationPayloadData,
  type NotificationPreferences,
  type NotificationType,
  type PushDispatchEvent,
} from '../types';

export interface NotificationsActionResult<T = void> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let handlerConfigured = false;
let lastRegisteredToken: string | null = null;

export function setupForegroundNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;

  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await setNotificationChannelAsync('bidal-default', {
    name: 'إشعارات بِدَال',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0F4C5C',
  });
}

function getEasProjectId(): string | null {
  const fromExtra = Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof fromExtra === 'string' && fromExtra.length > 0) {
    return fromExtra;
  }
  const fromEasConfig = Constants.easConfig?.projectId;
  if (typeof fromEasConfig === 'string' && fromEasConfig.length > 0) {
    return fromEasConfig;
  }
  return null;
}

export async function registerDevicePushToken(
  requestPermissionIfNeeded: boolean
): Promise<NotificationsActionResult<{ registered: boolean; permissionStatus: string }>> {
  if (Platform.OS === 'web') {
    return {
      ok: true,
      data: { registered: false, permissionStatus: 'unsupported_web' },
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  if (!Device.isDevice) {
    return {
      ok: true,
      data: { registered: false, permissionStatus: 'emulator_not_supported' },
    };
  }

  try {
    await ensureAndroidChannel();

    const { status: existingStatus } = await getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted' && requestPermissionIfNeeded) {
      const { status } = await requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return {
        ok: true,
        data: { registered: false, permissionStatus: finalStatus },
      };
    }

    const projectId = getEasProjectId();
    if (!projectId) {
      return {
        ok: false,
        errorMessage: 'معرّف مشروع Expo غير مهيأ لتسجيل الإشعارات.',
      };
    }

    const tokenRes = await getExpoPushTokenAsync({ projectId });
    const expoPushToken = tokenRes.data;

    if (!expoPushToken) {
      return {
        ok: false,
        errorMessage: 'تعذر الحصول على رمز الإشعارات لهذا الجهاز.',
      };
    }

    const platform: 'android' | 'ios' =
      Platform.OS === 'ios' ? 'ios' : 'android';

    const { error } = await supabase.from('push_tokens').upsert(
      {
        user_id: user.id,
        expo_push_token: expoPushToken,
        platform,
        device_name: Device.modelName ?? null,
        is_active: true,
        last_used_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,expo_push_token' }
    );

    if (error) {
      return {
        ok: false,
        errorMessage: 'تعذر حفظ رمز الإشعارات على الخادم.',
      };
    }

    lastRegisteredToken = expoPushToken;
    return {
      ok: true,
      data: { registered: true, permissionStatus: finalStatus },
    };
  } catch {
    return {
      ok: false,
      errorMessage: 'تعذر تفعيل الإشعارات على هذا الجهاز حاليًا.',
    };
  }
}

export async function deactivateCurrentDevicePushToken(): Promise<void> {
  if (!lastRegisteredToken) return;
  const tokenToDisable = lastRegisteredToken;
  lastRegisteredToken = null;

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    await supabase
      .from('push_tokens')
      .update({
        is_active: false,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .eq('expo_push_token', tokenToDisable);
  } catch {
    // Non-blocking cleanup on sign-out or opt-out
  }
}

export async function fetchNotificationPreferences(): Promise<
  NotificationsActionResult<NotificationPreferences>
> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { data, error } = await supabase
    .from('notification_preferences')
    .select(
      'push_enabled, new_message_enabled, listing_updates_enabled, listing_status_enabled, admin_notices_enabled'
    )
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return { ok: false, errorMessage: 'تعذر تحميل إعدادات الإشعارات.' };
  }

  if (!data) {
    return { ok: true, data: { ...DEFAULT_NOTIFICATION_PREFERENCES } };
  }

  return {
    ok: true,
    data: {
      pushEnabled: data.push_enabled,
      newMessageEnabled: data.new_message_enabled,
      listingUpdatesEnabled: data.listing_updates_enabled,
      listingStatusEnabled: data.listing_status_enabled,
      adminNoticesEnabled: data.admin_notices_enabled,
    },
  };
}

export async function updateNotificationPreferences(
  nextPrefs: NotificationPreferences
): Promise<NotificationsActionResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { error } = await supabase.from('notification_preferences').upsert(
    {
      user_id: user.id,
      push_enabled: nextPrefs.pushEnabled,
      new_message_enabled: nextPrefs.newMessageEnabled,
      listing_updates_enabled: nextPrefs.listingUpdatesEnabled,
      listing_status_enabled: nextPrefs.listingStatusEnabled,
      admin_notices_enabled: nextPrefs.adminNoticesEnabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return { ok: false, errorMessage: 'تعذر حفظ إعدادات الإشعارات.' };
  }

  if (!nextPrefs.pushEnabled) {
    await deactivateCurrentDevicePushToken();
  } else {
    await registerDevicePushToken(true);
  }

  return { ok: true };
}

export async function fetchMyNotifications(): Promise<
  NotificationsActionResult<NotificationItem[]>
> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, data, is_read, read_at, created_at')
    .eq('recipient_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return { ok: false, errorMessage: 'تعذر تحميل الإشعارات.' };
  }

  const items: NotificationItem[] = (data ?? []).map((row) => ({
    id: row.id,
    type: row.type as NotificationType,
    title: row.title,
    body: row.body,
    data:
      typeof row.data === 'object' && row.data !== null
        ? (row.data as NotificationPayloadData)
        : {},
    isRead: row.is_read,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));

  return { ok: true, data: items };
}

export async function markNotificationRead(
  notificationId: string
): Promise<void> {
  if (!UUID_REGEX.test(notificationId)) return;
  try {
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId);
  } catch {
    // Non-blocking read marker
  }
}

/**
 * Triggers the server-side Edge Function to deliver any pending notification
 * created by PostgreSQL triggers for this verified entity.
 * Never throws: push failure must never break chat/transaction/listing actions.
 */
export function triggerServerPushDispatch(
  event: PushDispatchEvent,
  entityId: string
): void {
  if (!UUID_REGEX.test(entityId)) return;
  void supabase.functions
    .invoke('send-push-notification', {
      body: { event, entityId },
    })
    .catch(() => {
      // Delivery failures are logged safely in public.notifications.push_status
    });
}

export function resolveNotificationNavigationTarget(
  rawData: unknown
): { pathname: string; params?: Record<string, string> } | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const data = rawData as NotificationPayloadData;

  if (
    typeof data.conversationId === 'string' &&
    UUID_REGEX.test(data.conversationId)
  ) {
    return {
      pathname: ROUTES.chatRoom,
      params: { id: data.conversationId },
    };
  }

  if (typeof data.listingId === 'string' && UUID_REGEX.test(data.listingId)) {
    return {
      pathname: ROUTES.listingDetail,
      params: { id: data.listingId },
    };
  }

  if (data.type === 'admin_notice') {
    return { pathname: ROUTES.notifications };
  }

  return null;
}
