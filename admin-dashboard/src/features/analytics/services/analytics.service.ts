import { type AdminActionResult, AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { fetchAdvancedAnalyticsFromDb } from "../repositories/analytics.repository";
import type { AdvancedAnalyticsView, AnalyticsDateFilterInput } from "../types/analytics.types";
import { normalizeAnalyticsDateRange, transformAdvancedAnalytics } from "../utils/chart-transforms";

/**
 * Server-side analytics aggregation service.
 * Strictly requires `analytics.read` and delegates all aggregation to PostgreSQL.
 */
export async function getAdminAdvancedAnalytics(
  input: AnalyticsDateFilterInput = {}
): Promise<AdminActionResult<AdvancedAnalyticsView>> {
  try {
    await requirePermission("analytics.read");
    const normalizedRange = normalizeAnalyticsDateRange(input);
    const client = await createSupabaseServerClient();
    const raw = await fetchAdvancedAnalyticsFromDb(client, normalizedRange);
    const view = transformAdvancedAnalytics(raw, normalizedRange);
    return { ok: true, data: view };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: err instanceof Error && err.message ? err.message : "تعذر تحميل التحليلات المتقدمة.",
    };
  }
}
