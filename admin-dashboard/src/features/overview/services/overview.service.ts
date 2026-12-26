import { AuthorizationError, type AdminActionResult } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

import { fetchOverviewAnalyticsRaw } from "../repositories/overview.repository";
import type { OverviewAnalyticsData, OverviewDateFilterInput } from "../types/overview.types";
import { computeOverviewAnalytics, normalizeOverviewDateRange } from "../utils/calculations";

/**
 * Server-side service for the BIDAL Admin Overview page.
 *
 * Security:
 * - Enforces `overview.read` strictly on the server before querying Supabase.
 * - Aggregates non-PII metrics inside PostgreSQL in a single RPC call.
 */
export async function getOverviewAnalytics(
  input: OverviewDateFilterInput = {}
): Promise<AdminActionResult<OverviewAnalyticsData>> {
  try {
    await requirePermission("overview.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        code: err.code,
        message: err.message,
      };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض إحصائيات النظرة العامة.",
    };
  }

  const normalizedRange = normalizeOverviewDateRange(input);
  const rawResult = await fetchOverviewAnalyticsRaw(normalizedRange);

  if (!rawResult.ok) {
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: rawResult.error.messageAr,
    };
  }

  return {
    ok: true,
    data: computeOverviewAnalytics(rawResult.data, normalizedRange),
  };
}
