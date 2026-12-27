import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { ROUTES } from '@/constants';
import { supabase } from '@/services/supabase';
import { isValidUuid } from '@/utils';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationItem,
  type NotificationPayloadData,
  type NotificationPreferences,
  type NotificationType,
  type PushDispatchEvent,
} from '../types';
import {
  ensureDeviceInstallationRegistered,
  signPushOwnershipChallenge,
} from './installationKeyService';

export interface NotificationsActionResult<T = void> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}

const LAST_PUSH_TOKEN_STORAGE_KEY = 'bidal:push:last_registered_token_v1';
const DEACTIVATE_TIMEOUT_MS = 3_000;

let handlerConfigured = false;
let channelsConfigured = false;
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

/**
 * Configures all Android notification channels with HIGH importance
 * and strict PRIVATE lock-screen visibility (never PUBLIC).
 */
async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android' || channelsConfigured) return;

  const baseConfig = {
    importance: AndroidImportance.HIGH,
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0A6565',
    sound: 'default' as const,
  };

  await Promise.all([
    setNotificationChannelAsync('bidal-messages', {
      ...baseConfig,
      name: 'رسائل المحادثات',
      description: 'تنبيهات الرسائل الجديدة في المحادثات',
    }),
    setNotificationChannelAsync('bidal-listings', {
      ...baseConfig,
      name: 'تحديثات الإعلانات',
      description: 'تنبيهات تحديثات الإعلانات وتغيير حالتها',
    }),
    setNotificationChannelAsync('bidal-admin', {
      ...baseConfig,
      name: 'إشعارات الإدارة',
      description: 'إشعارات وتنبيهات مهمة من إدارة بِدَال',
    }),
    setNotificationChannelAsync('bidal-default', {
      ...baseConfig,
      name: 'إشعارات بِدَال',
      description: 'إشعارات تطبيق بِدَال العامة',
    }),
  ]);

  channelsConfigured = true;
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

async function cacheRegisteredToken(token: string): Promise<void> {
  lastRegisteredToken = token;
  try {
    await AsyncStorage.setItem(LAST_PUSH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Non-blocking local cache write
  }
}

async function readAndClearCachedToken(): Promise<string | null> {
  let token = lastRegisteredToken;
  lastRegisteredToken = null;
  try {
    if (!token) {
      token = await AsyncStorage.getItem(LAST_PUSH_TOKEN_STORAGE_KEY);
    }
    await AsyncStorage.removeItem(LAST_PUSH_TOKEN_STORAGE_KEY);
  } catch {
    // Non-blocking local cache read
  }
  return token;
}

async function completeOwnershipTransferWithPoP(params: {
  userId: string;
  installationId: string;
  expoPushToken: string;
  platform: 'android' | 'ios';
  deviceName: string | null;
}): Promise<boolean> {
  const { data: challengeData, error: challengeErr } =
    await supabase.functions.invoke('verify-installation-push-registration', {
      body: {
        action: 'request_challenge',
        installationId: params.installationId,
        expoPushToken: params.expoPushToken,
      },
    });

  if (challengeErr || !challengeData) {
    return false;
  }

  const parsedChallenge = challengeData as {
    ok?: boolean;
    challengeId?: string;
    nonce?: string;
  };

  if (
    parsedChallenge.ok !== true ||
    !parsedChallenge.challengeId ||
    !parsedChallenge.nonce
  ) {
    return false;
  }

  const signatureHex = await signPushOwnershipChallenge({
    challengeId: parsedChallenge.challengeId,
    userId: params.userId,
    installationId: params.installationId,
    expoPushToken: params.expoPushToken,
    nonce: parsedChallenge.nonce,
  });

  if (!signatureHex) {
    return false;
  }

  const { data: verifyData, error: verifyErr } =
    await supabase.functions.invoke('verify-installation-push-registration', {
      body: {
        action: 'verify_transfer',
        challengeId: parsedChallenge.challengeId,
        installationId: params.installationId,
        expoPushToken: params.expoPushToken,
        nonce: parsedChallenge.nonce,
        signatureHex,
        platform: params.platform,
        deviceName: params.deviceName,
      },
    });

  if (verifyErr || !verifyData) {
    return false;
  }

  return (verifyData as { ok?: boolean }).ok === true;
}

export async function registerDevicePushToken(
  requestPermissionIfNeeded: boolean
): Promise<
  NotificationsActionResult<{ registered: boolean; permissionStatus: string }>
> {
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
    await ensureAndroidChannels();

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

    const installation = await ensureDeviceInstallationRegistered();
    if (!installation) {
      return {
        ok: false,
        errorMessage: 'تعذر تهيئة هوية الجهاز لتسجيل الإشعارات.',
      };
    }

    const platform: 'android' | 'ios' =
      Platform.OS === 'ios' ? 'ios' : 'android';
    const deviceName = Device.modelName ?? null;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'register_my_push_token',
      {
        p_expo_push_token: expoPushToken,
        p_platform: platform,
        p_installation_id: installation.installationId,
        p_device_name: deviceName,
      }
    );

    if (rpcError || !rpcData) {
      return {
        ok: false,
        errorMessage: 'تعذر حفظ رمز الإشعارات على الخادم.',
      };
    }

    const result = rpcData as { status?: string; registered?: boolean };

    if (result.status === 'challenge_required') {
      const transferred = await completeOwnershipTransferWithPoP({
        userId: user.id,
        installationId: installation.installationId,
        expoPushToken,
        platform,
        deviceName,
      });

      if (!transferred) {
        return {
          ok: false,
          errorMessage: 'تعذر التحقق من ملكية هذا الجهاز لتسجيل الإشعارات.',
        };
      }
    } else if (result.registered !== true) {
      return {
        ok: false,
        errorMessage: 'تعذر تفعيل رمز الإشعارات على الخادم.',
      };
    }

    await cacheRegisteredToken(expoPushToken);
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

/**
 * Deactivates the device's active push token for the current authenticated user.
 * MUST be invoked BEFORE supabase.auth.signOut() while the JWT is still valid.
 * Bounded by a 3s timeout so sign-out never hangs offline.
 */
export async function deactivateCurrentDevicePushToken(): Promise<void> {
  const tokenToDisable = await readAndClearCachedToken();
  if (!tokenToDisable) return;

  try {
    const rpcCall = supabase.rpc('deactivate_my_push_token', {
      p_expo_push_token: tokenToDisable,
    });

    await Promise.race([
      rpcCall,
      new Promise<void>((resolve) => setTimeout(resolve, DEACTIVATE_TIMEOUT_MS)),
    ]);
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
  if (!isValidUuid(notificationId)) return;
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
 * Kept as a safe no-op for caller compatibility.
 * Push dispatch is now triggered automatically on the backend by the
 * `dispatch_push_on_notification_insert` Database Webhook -> `dispatch-push-webhook`
 * using atomic `claim_token` fencing, preventing duplicate sends or client races.
 */
export function triggerServerPushDispatch(
  _event: PushDispatchEvent,
  _entityId: string
): void {
  // Server-driven via Database Webhook on public.notifications INSERT
}

export function resolveNotificationNavigationTarget(
  rawData: unknown
): { pathname: string; params?: Record<string, string> } | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const data = rawData as NotificationPayloadData;

  if (isValidUuid(data.conversationId)) {
    return {
      pathname: ROUTES.chatRoom,
      params: { id: data.conversationId },
    };
  }

  if (isValidUuid(data.listingId)) {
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
