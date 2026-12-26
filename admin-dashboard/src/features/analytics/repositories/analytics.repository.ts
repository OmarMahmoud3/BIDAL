import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase";
import { normalizeSupabaseError } from "@/lib/supabase";

import type { AdvancedAnalyticsRaw, NormalizedAnalyticsRange } from "../types/analytics.types";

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

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function fetchAdvancedAnalyticsFromDb(
  client: AdminDbClient,
  range: NormalizedAnalyticsRange
): Promise<AdvancedAnalyticsRaw> {
  const { data, error } = await client.rpc("admin_get_advanced_analytics", {
    p_from: range.fromIso ?? undefined,
    p_to: range.toIso ?? undefined,
  });

  if (error) {
    throw new Error(normalizeSupabaseError(error).messageAr);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    throw new Error("استجابة غير متوقعة أثناء جلب بيانات التحليلات المتقدمة.");
  }

  const rawRange = isRecord(payload.range) ? payload.range : {};
  const rawSummary = isRecord(payload.summary) ? payload.summary : {};
  const rawMod = isRecord(payload.moderation_performance) ? payload.moderation_performance : {};

  const usersDaily = Array.isArray(payload.user_registrations_daily)
    ? payload.user_registrations_daily.filter(isRecord).map((r) => ({
        date: asString(r.date),
        count: asNumber(r.count),
      }))
    : [];

  const listingsDaily = Array.isArray(payload.listings_created_daily)
    ? payload.listings_created_daily.filter(isRecord).map((r) => ({
        date: asString(r.date),
        count: asNumber(r.count),
      }))
    : [];

  const listingsByCategory = Array.isArray(payload.listings_by_category)
    ? payload.listings_by_category.filter(isRecord).map((r) => ({
        categoryId: asNullableString(r.category_id),
        nameAr: asString(r.name_ar, "غير مصنف"),
        count: asNumber(r.count),
      }))
    : [];

  const listingsByMode = Array.isArray(payload.listings_by_mode)
    ? payload.listings_by_mode.filter(isRecord).map((r) => ({
        mode: asString(r.mode),
        count: asNumber(r.count),
      }))
    : [];

  const transactionsDaily = Array.isArray(payload.transactions_daily)
    ? payload.transactions_daily.filter(isRecord).map((r) => ({
        date: asString(r.date),
        createdCount: asNumber(r.created_count),
        completedCount: asNumber(r.completed_count),
      }))
    : [];

  const transactionsByType = Array.isArray(payload.transactions_by_type)
    ? payload.transactions_by_type.filter(isRecord).map((r) => ({
        type: asString(r.type),
        totalCount: asNumber(r.total_count),
        completedCount: asNumber(r.completed_count),
      }))
    : [];

  const reportsDaily = Array.isArray(payload.reports_daily)
    ? payload.reports_daily.filter(isRecord).map((r) => ({
        date: asString(r.date),
        count: asNumber(r.count),
      }))
    : [];

  const reportsByStatus = Array.isArray(payload.reports_by_status)
    ? payload.reports_by_status.filter(isRecord).map((r) => ({
        status: asString(r.status),
        count: asNumber(r.count),
      }))
    : [];

  const reportsByReason = Array.isArray(payload.reports_by_reason)
    ? payload.reports_by_reason.filter(isRecord).map((r) => ({
        reason: asString(r.reason),
        count: asNumber(r.count),
      }))
    : [];

  return {
    range: {
      from: asString(rawRange.from),
      to: asString(rawRange.to),
      prevFrom: asString(rawRange.prev_from),
      prevTo: asString(rawRange.prev_to),
    },
    summary: {
      totalUsers: asNumber(rawSummary.total_users),
      usersBeforeRange: asNumber(rawSummary.users_before_range),
      newUsers: asNumber(rawSummary.new_users),
      prevNewUsers: asNumber(rawSummary.prev_new_users),
      newListings: asNumber(rawSummary.new_listings),
      prevNewListings: asNumber(rawSummary.prev_new_listings),
      activeListings: asNumber(rawSummary.active_listings),
      transactionsCreated: asNumber(rawSummary.transactions_created),
      prevTransactionsCreated: asNumber(rawSummary.prev_transactions_created),
      transactionsCompleted: asNumber(rawSummary.transactions_completed),
      prevTransactionsCompleted: asNumber(rawSummary.prev_transactions_completed),
      reportsCreated: asNumber(rawSummary.reports_created),
      prevReportsCreated: asNumber(rawSummary.prev_reports_created),
      openReportsNow: asNumber(rawSummary.open_reports_now),
    },
    userRegistrationsDaily: usersDaily,
    listingsCreatedDaily: listingsDaily,
    listingsByCategory,
    listingsByMode,
    transactionsDaily,
    transactionsByType,
    reportsDaily,
    reportsByStatus,
    reportsByReason,
    moderationPerformance: {
      reviewedInRange: asNumber(rawMod.reviewed_in_range),
      resolvedInRange: asNumber(rawMod.resolved_in_range),
      dismissedInRange: asNumber(rawMod.dismissed_in_range),
      openBacklog: asNumber(rawMod.open_backlog),
      avgResolutionHours: asNullableNumber(rawMod.avg_resolution_hours),
      medianResolutionHours: asNullableNumber(rawMod.median_resolution_hours),
    },
  };
}
