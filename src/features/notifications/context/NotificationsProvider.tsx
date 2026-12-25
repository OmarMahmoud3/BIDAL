import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef } from 'react';

import { useAuth } from '@/features/auth';
import {
  deactivateCurrentDevicePushToken,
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
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    setupForegroundNotificationHandler();
  }, []);

  // Register push token for authenticated users (respecting user preferences)
  useEffect(() => {
    let cancelled = false;

    const syncToken = async () => {
      if (status === 'authenticated' && user?.id) {
        prevUserIdRef.current = user.id;
        const prefsRes = await fetchNotificationPreferences();
        if (cancelled) return;
        const pushEnabled = prefsRes.ok ? (prefsRes.data?.pushEnabled ?? true) : true;
        if (pushEnabled) {
          await registerDevicePushToken(true);
        }
      } else if (status === 'unauthenticated' && prevUserIdRef.current) {
        prevUserIdRef.current = null;
        await deactivateCurrentDevicePushToken();
      }
    };

    void syncToken();
    return () => {
      cancelled = true;
    };
  }, [status, user?.id]);

  // Open linked screen when user taps a notification (warm or cold start)
  useEffect(() => {
    if (status !== 'authenticated') return;

    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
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
      subscription.remove();
    };
  }, [router, status]);

  return <>{children}</>;
}
