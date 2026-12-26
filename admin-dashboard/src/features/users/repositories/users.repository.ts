import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  isUserAccountStatus,
  type ValidatedSetUserAccountStatusInput,
} from "../schemas/user-moderation.schema";
import type {
  AdminUserDetail,
  AdminUserListItem,
  NormalizedUserListFilters,
  PaginatedUsersResult,
  UpdatedUserStatusResult,
  UserAccountStatus,
} from "../types/user.types";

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

function asStatus(value: unknown): UserAccountStatus {
  return isUserAccountStatus(value) ? value : "active";
}

function parseListItem(row: JsonRecord): AdminUserListItem {
  return {
    id: asString(row.id),
    fullName: asString(row.full_name, "مستخدم بدون اسم"),
    governorate: asNullableString(row.governorate),
    city: asNullableString(row.city),
    educationStage: asNullableString(row.education_stage),
    gradeLevel: asNullableString(row.grade_level),
    avatarUrl: asNullableString(row.avatar_url),
    accountStatus: asStatus(row.account_status),
    suspendedAt: asNullableString(row.suspended_at),
    createdAt: asString(row.created_at),
    listingsCount: asNumber(row.listings_count),
    reportsAgainstCount: asNumber(row.reports_against_count),
  };
}

function parseUserDetail(payload: unknown): AdminUserDetail | null {
  if (!isRecord(payload)) return null;
  const activity = isRecord(payload.activity) ? payload.activity : {};

  return {
    id: asString(payload.id),
    fullName: asString(payload.full_name, "مستخدم بدون اسم"),
    governorate: asNullableString(payload.governorate),
    city: asNullableString(payload.city),
    educationStage: asNullableString(payload.education_stage),
    gradeLevel: asNullableString(payload.grade_level),
    bio: asNullableString(payload.bio),
    avatarUrl: asNullableString(payload.avatar_url),
    accountStatus: asStatus(payload.account_status),
    suspendedAt: asNullableString(payload.suspended_at),
    suspensionReason: asNullableString(payload.suspension_reason),
    createdAt: asString(payload.created_at),
    updatedAt: asString(payload.updated_at),
    isActiveAdmin: payload.is_active_admin === true,
    activity: {
      totalListings: asNumber(activity.total_listings),
      activeListings: asNumber(activity.active_listings),
      completedTransactions: asNumber(activity.completed_transactions),
      reportsAgainstCount: asNumber(activity.reports_against_count),
      reportsFiledCount: asNumber(activity.reports_filed_count),
      ratingsCount: asNumber(activity.ratings_count),
      averageRating:
        typeof activity.average_rating === "number" && Number.isFinite(activity.average_rating)
          ? activity.average_rating
          : null,
    },
  };
}

/**
 * Fetches paginated, filtered user records via `public.admin_list_users`.
 * Must ONLY be called behind `requirePermission("users.read")`.
 */
export async function fetchAdminUsersList(
  filters: NormalizedUserListFilters
): Promise<SupabaseResult<PaginatedUsersResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_list_users", {
      p_search: filters.search || undefined,
      p_status: filters.status === "all" ? undefined : filters.status,
      p_governorate: filters.governorate || undefined,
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
          code: "INVALID_USERS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة قائمة المستخدمين من الخادم.",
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

/**
 * Fetches safe public profile & activity summary via `public.admin_get_user_detail`.
 * Must ONLY be called behind `requirePermission("users.read")`.
 */
export async function fetchAdminUserDetail(
  userId: string
): Promise<SupabaseResult<AdminUserDetail | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_get_user_detail", {
      p_user_id: userId,
    });

    if (error) {
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    if (data === null || data === undefined) {
      return { ok: true, data: null };
    }

    return {
      ok: true,
      data: parseUserDetail(data),
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

/**
 * Updates user account moderation status via `public.admin_set_user_account_status`.
 * Must ONLY be called behind `requirePermission("users.suspend")`.
 */
export async function updateUserAccountStatus(
  input: ValidatedSetUserAccountStatusInput
): Promise<SupabaseResult<UpdatedUserStatusResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_set_user_account_status", {
      p_target_user_id: input.targetUserId,
      p_status: input.status,
      p_reason: input.reason,
    });

    if (error) {
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    const row = Array.isArray(data) ? data[0] : null;
    if (!row || !isUserAccountStatus(row.account_status)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_MODERATION_RESPONSE",
          status: null,
          messageAr: "لم تُعد قاعدة البيانات نتيجة صالحة لتحديث حالة الحساب.",
        },
      };
    }

    return {
      ok: true,
      data: {
        userId: row.user_id,
        accountStatus: row.account_status,
        suspendedAt: row.suspended_at ?? null,
        suspensionReason: row.suspension_reason ?? null,
        updatedAt: row.updated_at,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}
