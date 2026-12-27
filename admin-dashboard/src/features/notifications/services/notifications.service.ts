import { type AdminActionResult, AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

import {
  deleteNotificationCampaignInDb,
  getNotificationCampaignDetailFromDb,
  listNotificationCampaignsFromDb,
  previewNotificationAudienceFromDb,
  sendNotificationCampaignInDb,
} from "../repositories/notifications.repository";
import {
  type AudiencePreviewInput,
  audiencePreviewInputSchema,
  type CampaignPaginationInput,
  type DeleteNotificationCampaignInput,
  deleteNotificationCampaignInputSchema,
  isValidUuid,
  normalizeCampaignPagination,
  type SendNotificationCampaignInput,
  sendNotificationCampaignInputSchema,
} from "../schemas/notification.schema";
import type {
  AudiencePreviewResult,
  DeleteNotificationCampaignResult,
  NotificationCampaignDetail,
  NotificationCampaignListResult,
  SendNotificationCampaignResult,
} from "../types/notification.types";

export async function previewAdminNotificationAudience(
  rawInput: AudiencePreviewInput
): Promise<AdminActionResult<AudiencePreviewResult>> {
  try {
    const admin = await requirePermission("notifications.send");

    const parsed = audiencePreviewInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "بيانات الجمهور المستهدف غير صالحة.",
      };
    }

    if (parsed.data.audienceType === "all_active_users" && admin.role !== "super_admin") {
      return {
        ok: false,
        code: "FORBIDDEN_MISSING_PERMISSION",
        message: "البث العام لجميع المستخدمين متاح فقط للمشرف العام (Super Admin).",
      };
    }

    const client = await createSupabaseServerClient();
    const preview = await previewNotificationAudienceFromDb(client, parsed.data);
    return { ok: true, data: preview };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر معاينة الجمهور المستهدف."),
    };
  }
}

export async function sendAdminNotificationCampaign(
  rawInput: SendNotificationCampaignInput
): Promise<AdminActionResult<SendNotificationCampaignResult>> {
  try {
    const admin = await requirePermission("notifications.send");

    const parsed = sendNotificationCampaignInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "بيانات حملة الإشعارات غير صالحة.",
      };
    }

    if (parsed.data.audienceType === "all_active_users" && admin.role !== "super_admin") {
      return {
        ok: false,
        code: "FORBIDDEN_MISSING_PERMISSION",
        message: "البث العام لجميع المستخدمين متاح فقط للمشرف العام (Super Admin).",
      };
    }

    const client = await createSupabaseServerClient();
    const result = await sendNotificationCampaignInDb(client, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر جدولة حملة الإشعارات."),
    };
  }
}

export async function listAdminNotificationCampaigns(
  input: CampaignPaginationInput = {}
): Promise<AdminActionResult<NotificationCampaignListResult>> {
  try {
    await requirePermission("notifications.send");
    const { page, pageSize } = normalizeCampaignPagination(input);
    const client = await createSupabaseServerClient();
    const result = await listNotificationCampaignsFromDb(client, page, pageSize);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحميل سجل حملات الإشعارات."),
    };
  }
}

export async function getAdminNotificationCampaignDetail(
  campaignId: string
): Promise<AdminActionResult<NotificationCampaignDetail | null>> {
  try {
    await requirePermission("notifications.send");
    if (!isValidUuid(campaignId)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "معرّف حملة الإشعارات غير صالح.",
      };
    }

    const client = await createSupabaseServerClient();
    const detail = await getNotificationCampaignDetailFromDb(client, campaignId.trim());
    return { ok: true, data: detail };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحميل تفاصيل الحملة."),
    };
  }
}

export async function deleteAdminNotificationCampaign(
  rawInput: DeleteNotificationCampaignInput
): Promise<AdminActionResult<DeleteNotificationCampaignResult>> {
  try {
    await requirePermission("notifications.send");

    const parsed = deleteNotificationCampaignInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "بيانات حذف الحملة غير صالحة.",
      };
    }

    const client = await createSupabaseServerClient();
    const result = await deleteNotificationCampaignInDb(client, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر حذف حملة الإشعارات."),
    };
  }
}
