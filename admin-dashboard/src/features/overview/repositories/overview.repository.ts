import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { NormalizedDateRange, OverviewRawAnalytics } from "../types/overview.types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function parseOverviewPayload(payload: unknown): OverviewRawAnalytics | null {
  if (!isRecord(payload)) return null;

  const range = isRecord(payload.range) ? payload.range : {};
  const totals = isRecord(payload.totals) ? payload.totals : {};

  const usersOverTime = Array.isArray(payload.users_over_time)
    ? payload.users_over_time.filter(isRecord).map((row) => ({
        date: asString(row.date),
        count: asNumber(row.count),
      }))
    : [];

  const listingsByCategory = Array.isArray(payload.listings_by_category)
    ? payload.listings_by_category.filter(isRecord).map((row) => ({
        categoryId: asString(row.category_id),
        nameAr: asString(row.name_ar, "غير مصنف"),
        count: asNumber(row.count),
      }))
    : [];

  const listingsByStatus = Array.isArray(payload.listings_by_status)
    ? payload.listings_by_status.filter(isRecord).map((row) => ({
        status: asString(row.status),
        count: asNumber(row.count),
      }))
    : [];

  const transactionsByStatus = Array.isArray(payload.transactions_by_status)
    ? payload.transactions_by_status.filter(isRecord).map((row) => ({
        status: asString(row.status),
        count: asNumber(row.count),
      }))
    : [];

  const recentAdminActivity = Array.isArray(payload.recent_admin_activity)
    ? payload.recent_admin_activity.filter(isRecord).map((row) => ({
        id: asString(row.id),
        action: asString(row.action),
        entityType: asString(row.entity_type),
        actorRole: asString(row.actor_role),
        reason: typeof row.reason === "string" ? row.reason : null,
        createdAt: asString(row.created_at),
      }))
    : [];

  return {
    rangeFrom: asString(range.from),
    rangeTo: asString(range.to),
    canReadAudit: payload.can_read_audit === true,
    totals: {
      totalUsers: asNumber(totals.total_users),
      newUsersInRange: asNumber(totals.new_users_in_range),
      totalListings: asNumber(totals.total_listings),
      activeListings: asNumber(totals.active_listings),
      listingsInRange: asNumber(totals.listings_in_range),
      totalReports: asNumber(totals.total_reports),
      openReports: asNumber(totals.open_reports),
      totalTransactions: asNumber(totals.total_transactions),
      transactionsInRange: asNumber(totals.transactions_in_range),
      completedTransactions: asNumber(totals.completed_transactions),
      pendingTransactions: asNumber(totals.pending_transactions),
    },
    usersOverTime,
    listingsByCategory,
    listingsByStatus,
    transactionsByStatus,
    recentAdminActivity,
  };
}

/**
 * Fetches server-side aggregated overview analytics in a single PostgreSQL RPC call.
 * Must ONLY be called behind `requirePermission("overview.read")`.
 */
export async function fetchOverviewAnalyticsRaw(
  range: NormalizedDateRange
): Promise<SupabaseResult<OverviewRawAnalytics>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_get_overview_analytics", {
      p_from: range.fromIso ?? undefined,
      p_to: range.toIso ?? undefined,
    });

    if (error) {
      return {
        ok: false,
        error: normalizeSupabaseError(error),
      };
    }

    const parsed = parseOverviewPayload(data);
    if (!parsed) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_ANALYTICS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة بيانات التحليلات المجمعة من الخادم.",
        },
      };
    }

    return {
      ok: true,
      data: parsed,
    };
  } catch (err) {
    return {
      ok: false,
      error: normalizeSupabaseError(err),
    };
  }
}
