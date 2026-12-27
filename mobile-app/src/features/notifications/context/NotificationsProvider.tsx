import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef } from 'react';

import { useAuth } from '@/features/auth';
import {
  fetchNotificationPreferences,
  markNotificationRead,
  registerDevicePushToken,
  resolveNotificationNavigationTarget,
  setupForegroundNotificationHandler,
} from '../services/notificationsService';
import type { NotificationPayloadData } from '../types';

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, user } = useAuth();
  const lastHandledResponseIdRef = useRef<string | null>(null);

  useEffect(() => {
    setupForegroundNotificationHandler();
  }, []);

  // Register push token strictly for normal authenticated sessions (never during password_recovery)
  useEffect(() => {
    let cancelled = false;

    const syncToken = async () => {
      if (status === 'authenticated' && user?.id) {
        const prefsRes = await fetchNotificationPreferences();
        if (cancelled) return;
        const pushEnabled = prefsRes.ok
          ? (prefsRes.data?.pushEnabled ?? true)
          : true;
        if (pushEnabled) {
          await registerDevicePushToken(true);
        }
      }
    };

    void syncToken();
    return () => {
      cancelled = true;
    };
  }, [status, user?.id]);

  // Open linked screen when user taps a notification (warm or cold start).
  // Strictly gated on status === 'authenticated' (blocks unauthenticated & password_recovery).
  useEffect(() => {
    if (status !== 'authenticated') return;
    let active = true;

    const handleResponse = (
      response: Notifications.NotificationResponse | null
    ) => {
      if (!active || !response) return;
      const responseId = response.notification.request.identifier;
      if (lastHandledResponseIdRef.current === responseId) return;
      lastHandledResponseIdRef.current = responseId;

      const rawData = response.notification.request.content.data as
        | NotificationPayloadData
        | undefined;

      if (rawData?.notificationId) {
        void markNotificationRead(rawData.notificationId);
      }

      const target = resolveNotificationNavigationTarget(rawData);
      if (target) {
        router.push(target as never);
      }
    };

    void Notifications.getLastNotificationResponseAsync().then(handleResponse);

    const subscription =
      Notifications.addNotificationResponseReceivedListener(handleResponse);

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router, status]);

  return <>{children}</>;
}
