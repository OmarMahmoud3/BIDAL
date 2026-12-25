export type NotificationType =
  | 'new_message'
  | 'listing_update'
  | 'listing_status_change'
  | 'admin_notice';

export type PushDispatchEvent = 'message' | 'transaction' | 'listing_status';

export interface NotificationPayloadData {
  type?: NotificationType;
  conversationId?: string;
  listingId?: string;
  notificationId?: string;
  status?: string;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: NotificationPayloadData;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  newMessageEnabled: boolean;
  listingUpdatesEnabled: boolean;
  listingStatusEnabled: boolean;
  adminNoticesEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  pushEnabled: true,
  newMessageEnabled: true,
  listingUpdatesEnabled: true,
  listingStatusEnabled: true,
  adminNoticesEnabled: true,
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  new_message: 'رسالة جديدة',
  listing_update: 'تحديث عملية / إعلان',
  listing_status_change: 'تغيير حالة إعلان',
  admin_notice: 'إشعار إداري',
};
