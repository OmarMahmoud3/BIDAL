export { NotificationsProvider } from './context/NotificationsProvider';
export {
  deactivateCurrentDevicePushToken,
  fetchMyNotifications,
  fetchNotificationPreferences,
  markNotificationRead,
  registerDevicePushToken,
  resolveNotificationNavigationTarget,
  setupForegroundNotificationHandler,
  triggerServerPushDispatch,
  updateNotificationPreferences,
} from './services/notificationsService';
export {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_TYPE_LABELS,
  type NotificationItem,
  type NotificationPayloadData,
  type NotificationPreferences,
  type NotificationType,
  type PushDispatchEvent,
} from './types';
