export type NotificationAudienceType = "single_user" | "governorate" | "all_active_users";

export type NotificationTemplateKey =
  "custom" | "maintenance_notice" | "policy_reminder" | "safety_alert" | "account_update";

export interface NotificationTemplate {
  key: NotificationTemplateKey;
  labelAr: string;
  descriptionAr: string;
  defaultTitle: string;
  defaultBody: string;
}

export interface AudiencePreviewResult {
  audienceType: NotificationAudienceType;
  totalMatching: number;
  eligibleCount: number;
  optedOutCount: number;
  maxAllowed: number;
}

export interface SendNotificationCampaignResult {
  campaignId: string;
  deduplicated: boolean;
  recipientsCount: number;
  createdAt: string;
}

export interface DeleteNotificationCampaignResult {
  campaignId: string;
  deletedNotificationsCount: number;
  deletedAt: string;
}

export interface NotificationCampaignListItem {
  id: string;
  title: string;
  templateKey: string | null;
  audienceType: NotificationAudienceType;
  targetGovernorate: string | null;
  targetUserId: string | null;
  senderRole: string;
  eligibleRecipientsCount: number;
  pendingCount: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  readCount: number;
  createdAt: string;
}

export interface NotificationCampaignListResult {
  items: NotificationCampaignListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CampaignDeliveryStats {
  total: number;
  pending: number;
  sent: number;
  skipped: number;
  failed: number;
  read: number;
}

export interface CampaignErrorBreakdownItem {
  errorCode: string;
  count: number;
}

export interface NotificationCampaignDetail {
  id: string;
  title: string;
  body: string;
  templateKey: string | null;
  audienceType: NotificationAudienceType;
  targetUserId: string | null;
  targetGovernorate: string | null;
  senderRole: string;
  eligibleRecipientsCount: number;
  createdAt: string;
  delivery: CampaignDeliveryStats;
  errorBreakdown: CampaignErrorBreakdownItem[];
}
