import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  isReportPriority,
  isReportReason,
  isReportStatus,
  type ValidatedTransitionReportInput,
} from "../schemas/report-moderation.schema";
import type {
  AdminReportDetail,
  AdminReportListItem,
  NormalizedReportListFilters,
  PaginatedReportsResult,
  ReportModerationEvent,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  TransitionedReportResult,
} from "../types/report.types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asStatus(value: unknown): ReportStatus {
  return isReportStatus(value) ? value : "open";
}

function asReason(value: unknown): ReportReason {
  return isReportReason(value) ? value : "other";
}

function asPriority(value: unknown): ReportPriority {
  return isReportPriority(value) ? value : "normal";
}

function asTargetType(value: unknown): ReportTargetType {
  if (value === "listing" || value === "user" || value === "conversation") return value;
  return "listing";
}

function parseListItem(row: JsonRecord): AdminReportListItem {
  return {
    id: asString(row.id),
    reason: asReason(row.reason),
    status: asStatus(row.status),
    priority: asPriority(row.priority),
    targetType: asTargetType(row.target_type),
    targetListingId: asNullableString(row.target_listing_id),
    targetListingTitle: asNullableString(row.target_listing_title),
    targetUserId: asNullableString(row.target_user_id),
    targetUserName: asNullableString(row.target_user_name),
    hasConversationTarget: row.has_conversation_target === true,
    reporterId: asString(row.reporter_id),
    reporterName: asString(row.reporter_name, "مستخدم"),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    reviewedAt: asNullableString(row.reviewed_at),
  };
}

function parseDetail(payload: unknown): AdminReportDetail | null {
  if (!isRecord(payload)) return null;

  const reporterObj = isRecord(payload.reporter) ? payload.reporter : null;
  const targetUserObj = isRecord(payload.target_user) ? payload.target_user : null;
  const targetListingObj = isRecord(payload.target_listing) ? payload.target_listing : null;

  const moderationHistory: ReportModerationEvent[] = Array.isArray(payload.moderation_history)
    ? payload.moderation_history.filter(isRecord).map((ev) => ({
        id: asString(ev.id),
        action: asString(ev.action),
        actorRole: asString(ev.actor_role),
        reason: asNullableString(ev.reason),
        previousStatus: asNullableString(ev.previous_status),
        newStatus: asNullableString(ev.new_status),
        createdAt: asString(ev.created_at),
      }))
    : [];

  return {
    id: asString(payload.id),
    reason: asReason(payload.reason),
    details: asNullableString(payload.details),
    status: asStatus(payload.status),
    priority: asPriority(payload.priority),
    resolutionNote: asNullableString(payload.resolution_note),
    reviewedAt: asNullableString(payload.reviewed_at),
    createdAt: asString(payload.created_at),
    updatedAt: asString(payload.updated_at),
    targetConversationId: asNullableString(payload.target_conversation_id),
    reporter: reporterObj
      ? {
          id: asString(reporterObj.id),
          fullName: asString(reporterObj.full_name, "مستخدم"),
          governorate: asNullableString(reporterObj.governorate),
          accountStatus: asString(reporterObj.account_status, "active"),
        }
      : null,
    targetUser: targetUserObj
      ? {
          id: asString(targetUserObj.id),
          fullName: asString(targetUserObj.full_name, "مستخدم"),
          governorate: asNullableString(targetUserObj.governorate),
          accountStatus: asString(targetUserObj.account_status, "active"),
        }
      : null,
    targetListing: targetListingObj
      ? {
          id: asString(targetListingObj.id),
          title: asString(targetListingObj.title, "إعلان"),
          status: asString(targetListingObj.status, "active"),
          ownerId: asString(targetListingObj.owner_id),
          updatedAt: asString(targetListingObj.updated_at),
        }
      : null,
    moderationHistory,
  };
}

export async function fetchAdminReportsList(
  filters: NormalizedReportListFilters
): Promise<SupabaseResult<PaginatedReportsResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_list_reports", {
      p_status: filters.status === "all" ? undefined : filters.status,
      p_reason: filters.reason === "all" ? undefined : filters.reason,
      p_priority: filters.priority === "all" ? undefined : filters.priority,
      p_search: filters.search || undefined,
      p_page: filters.page,
      p_page_size: filters.pageSize,
    });

    if (error) {
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    const payload: unknown = data;
    if (!isRecord(payload)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_REPORTS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة قائمة البلاغات من الخادم.",
        },
      };
    }

    const items = Array.isArray(payload.items)
      ? payload.items.filter(isRecord).map(parseListItem)
      : [];

    return {
      ok: true,
      data: {
        items,
        total: asNumber(payload.total),
        page: asNumber(payload.page, filters.page),
        pageSize: asNumber(payload.page_size, filters.pageSize),
        filters,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function fetchAdminReportDetail(
  reportId: string
): Promise<SupabaseResult<AdminReportDetail | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_get_report_detail", {
      p_report_id: reportId,
    });

    if (error) {
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    if (data === null || data === undefined) {
      return { ok: true, data: null };
    }

    return { ok: true, data: parseDetail(data) };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function transitionReportRecord(
  input: ValidatedTransitionReportInput
): Promise<SupabaseResult<TransitionedReportResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_transition_report", {
      p_report_id: input.reportId,
      p_new_status: input.newStatus,
      p_resolution_note: input.resolutionNote || undefined,
      p_priority: input.priority ?? undefined,
      p_expected_updated_at: input.expectedUpdatedAt ?? undefined,
    });

    if (error) {
      if (error.code === "40001") {
        return {
          ok: false,
          error: {
            category: "conflict",
            code: "40001",
            status: 409,
            messageAr:
              "تم تحديث هذا البلاغ في عملية متزامنة أخرى. يرجى تحديث الصفحة ثم المحاولة مجددًا.",
          },
        };
      }
      if (error.message?.includes("INVALID_REPORT_TRANSITION")) {
        return {
          ok: false,
          error: {
            category: "validation",
            code: "INVALID_REPORT_TRANSITION",
            status: 400,
            messageAr: "هذا الانتقال في حالة البلاغ غير مسموح به أو تم إغلاق البلاغ بالفعل.",
          },
        };
      }
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    const row = Array.isArray(data) ? data[0] : null;
    if (!row || !isReportStatus(row.status) || !isReportPriority(row.priority)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_REPORT_RESPONSE",
          status: null,
          messageAr: "لم تُعد قاعدة البيانات نتيجة صالحة لتحديث البلاغ.",
        },
      };
    }

    return {
      ok: true,
      data: {
        reportId: row.report_id,
        status: row.status,
        priority: row.priority,
        resolutionNote: row.resolution_note ?? null,
        reviewedAt: row.reviewed_at ?? null,
        updatedAt: row.updated_at,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}
