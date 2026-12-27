import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase";
import { normalizeSupabaseError } from "@/lib/supabase";

import type {
  AudiencePreviewInput,
  DeleteNotificationCampaignInput,
  SendNotificationCampaignInput,
} from "../schemas/notification.schema";
import type {
  AudiencePreviewResult,
  CampaignDeliveryStats,
  CampaignErrorBreakdownItem,
  DeleteNotificationCampaignResult,
  NotificationAudienceType,
  NotificationCampaignDetail,
  NotificationCampaignListItem,
  NotificationCampaignListResult,
  SendNotificationCampaignResult,
} from "../types/notification.types";

type AdminDbClient = SupabaseClient<Database>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asAudienceType(value: unknown): NotificationAudienceType {
  if (value === "single_user" || value === "governorate" || value === "all_active_users") {
    return value;
  }
  return "single_user";
}

function mapRpcError(error: { message?: string; code?: string }): Error {
  const msg = error.message ?? "";
  if (msg.includes("RATE_LIMIT_EXCEEDED")) {
    return new Error(
      "تم بلوغ الحد الأقصى لإرسال الإشعارات (10 حملات خلال 15 دقيقة). يرجى الانتظار قليلًا."
    );
  }
  if (msg.includes("MASS_BROADCAST_FORBIDDEN")) {
    return new Error("البث العام لجميع المستخدمين متاح فقط للمشرف العام (Super Admin).");
  }
  if (msg.includes("EMPTY_AUDIENCE")) {
    return new Error(
      "لا يوجد مستخدمون نشطون ومفعّلون لاستقبال الإشعارات الإدارية ضمن الجمهور المختار."
    );
  }
  if (msg.includes("AUDIENCE_LIMIT_EXCEEDED")) {
    return new Error("عدد المستلمين يتجاوز الحد الأقصى المسموح به للحملة الواحدة (5000 مستخدم).");
  }
  if (msg.includes("CAMPAIGN_NOT_FOUND") || error.code === "P0002") {
    return new Error("حملة الإشعارات غير موجودة أو تم حذفها بالفعل.");
  }
  if (msg.includes("INVALID_REASON")) {
    return new Error("سبب الحذف يجب أن يكون بين 5 و300 حرف.");
  }
  if (msg.includes("FORBIDDEN") || error.code === "42501") {
    return new Error("لا تملك صلاحية إرسال أو عرض الإشعارات الإدارية.");
  }
  return new Error(normalizeSupabaseError(error).messageAr);
}

export async function previewNotificationAudienceFromDb(
  client: AdminDbClient,
  input: AudiencePreviewInput
): Promise<AudiencePreviewResult> {
  const { data, error } = await client.rpc("admin_preview_notification_audience", {
    p_audience_type: input.audienceType,
    p_target_user_id:
      input.audienceType === "single_user" ? (input.targetUserId ?? undefined) : undefined,
    p_target_governorate:
      input.audienceType === "governorate" ? (input.targetGovernorate ?? undefined) : undefined,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    throw new Error("استجابة غير متوقعة أثناء معاينة الجمهور المستهدف.");
  }

  return {
    audienceType: asAudienceType(payload.audience_type),
    totalMatching: asNumber(payload.total_matching),
    eligibleCount: asNumber(payload.eligible_count),
    optedOutCount: asNumber(payload.opted_out_count),
    maxAllowed: asNumber(payload.max_allowed, 5000),
  };
}

export async function sendNotificationCampaignInDb(
  client: AdminDbClient,
  input: SendNotificationCampaignInput
): Promise<SendNotificationCampaignResult> {
  const { data, error } = await client.rpc("admin_send_notification_campaign", {
    p_idempotency_key: input.idempotencyKey,
    p_title: input.title,
    p_body: input.body,
    p_audience_type: input.audienceType,
    p_target_user_id:
      input.audienceType === "single_user" ? (input.targetUserId ?? undefined) : undefined,
    p_target_governorate:
      input.audienceType === "governorate" ? (input.targetGovernorate ?? undefined) : undefined,
    p_template_key: input.templateKey ?? undefined,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    throw new Error("استجابة غير متوقعة أثناء جدولة حملة الإشعارات.");
  }

  return {
    campaignId: asString(payload.campaign_id),
    deduplicated: payload.deduplicated === true,
    recipientsCount: asNumber(payload.recipients_count),
    createdAt: asString(payload.created_at),
  };
}

function parseCampaignListItem(row: Record<string, unknown>): NotificationCampaignListItem {
  return {
    id: asString(row.id),
    title: asString(row.title),
    templateKey: asNullableString(row.template_key),
    audienceType: asAudienceType(row.audience_type),
    targetGovernorate: asNullableString(row.target_governorate),
    targetUserId: asNullableString(row.target_user_id),
    senderRole: asString(row.sender_role),
    eligibleRecipientsCount: asNumber(row.eligible_recipients_count),
    pendingCount: asNumber(row.pending_count),
    sentCount: asNumber(row.sent_count),
    skippedCount: asNumber(row.skipped_count),
    failedCount: asNumber(row.failed_count),
    readCount: asNumber(row.read_count),
    createdAt: asString(row.created_at),
  };
}

export async function listNotificationCampaignsFromDb(
  client: AdminDbClient,
  page: number,
  pageSize: number
): Promise<NotificationCampaignListResult> {
  const { data, error } = await client.rpc("admin_list_notification_campaigns", {
    p_page: page,
    p_page_size: pageSize,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    return { items: [], total: 0, page, pageSize };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items = rawItems.filter(isRecord).map(parseCampaignListItem);

  return {
    items,
    total: asNumber(payload.total),
    page: asNumber(payload.page, page),
    pageSize: asNumber(payload.page_size, pageSize),
  };
}

export async function getNotificationCampaignDetailFromDb(
  client: AdminDbClient,
  campaignId: string
): Promise<NotificationCampaignDetail | null> {
  const { data, error } = await client.rpc("admin_get_notification_campaign_detail", {
    p_campaign_id: campaignId,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const payload: unknown = data;
  if (payload === null || payload === undefined) {
    return null;
  }
  if (!isRecord(payload)) {
    return null;
  }

  const rawDelivery = isRecord(payload.delivery) ? payload.delivery : {};
  const delivery: CampaignDeliveryStats = {
    total: asNumber(rawDelivery.total),
    pending: asNumber(rawDelivery.pending),
    sent: asNumber(rawDelivery.sent),
    skipped: asNumber(rawDelivery.skipped),
    failed: asNumber(rawDelivery.failed),
    read: asNumber(rawDelivery.read),
  };

  const rawErrors = Array.isArray(payload.error_breakdown) ? payload.error_breakdown : [];
  const errorBreakdown: CampaignErrorBreakdownItem[] = rawErrors.filter(isRecord).map((e) => ({
    errorCode: asString(e.error_code, "UNKNOWN"),
    count: asNumber(e.count),
  }));

  return {
    id: asString(payload.id),
    title: asString(payload.title),
    body: asString(payload.body),
    templateKey: asNullableString(payload.template_key),
    audienceType: asAudienceType(payload.audience_type),
    targetUserId: asNullableString(payload.target_user_id),
    targetGovernorate: asNullableString(payload.target_governorate),
    senderRole: asString(payload.sender_role),
    eligibleRecipientsCount: asNumber(payload.eligible_recipients_count),
    createdAt: asString(payload.created_at),
    delivery,
    errorBreakdown,
  };
}

export async function deleteNotificationCampaignInDb(
  client: AdminDbClient,
  input: DeleteNotificationCampaignInput
): Promise<DeleteNotificationCampaignResult> {
  const { data, error } = await client.rpc("admin_delete_notification_campaign", {
    p_campaign_id: input.campaignId,
    p_reason: input.reason,
  });

  if (error) {
    throw mapRpcError(error);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    throw new Error("استجابة غير متوقعة أثناء حذف حملة الإشعارات.");
  }

  return {
    campaignId: asString(payload.campaign_id, input.campaignId),
    deletedNotificationsCount: asNumber(payload.deleted_notifications_count),
    deletedAt: asString(payload.deleted_at),
  };
}
