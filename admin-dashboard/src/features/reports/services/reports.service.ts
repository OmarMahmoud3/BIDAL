import { AuthorizationError, type AdminActionResult } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

import {
  fetchAdminReportDetail,
  fetchAdminReportsList,
  transitionReportRecord,
} from "../repositories/reports.repository";
import {
  isValidReportUuid,
  normalizeReportListFilters,
  transitionReportSchema,
  type TransitionReportInput,
} from "../schemas/report-moderation.schema";
import type {
  AdminReportDetail,
  AdminReportListFilters,
  PaginatedReportsResult,
  TransitionedReportResult,
} from "../types/report.types";

export async function listAdminReports(
  rawFilters: AdminReportListFilters = {}
): Promise<AdminActionResult<PaginatedReportsResult>> {
  try {
    await requirePermission("reports.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض قائمة البلاغات.",
    };
  }

  const filters = normalizeReportListFilters(rawFilters);
  const res = await fetchAdminReportsList(filters);

  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

export async function getAdminReportDetail(
  reportId: string
): Promise<AdminActionResult<AdminReportDetail | null>> {
  try {
    await requirePermission("reports.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض تفاصيل البلاغ.",
    };
  }

  if (!isValidReportUuid(reportId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "معرّف البلاغ غير صالح.",
    };
  }

  const res = await fetchAdminReportDetail(reportId.trim());
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Transitions a report through the strict moderation state machine.
 * Requires `reports.resolve` (support agents & analysts denied).
 */
export async function transitionAdminReport(
  rawInput: TransitionReportInput
): Promise<AdminActionResult<TransitionedReportResult>> {
  try {
    await requirePermission("reports.resolve");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية اتخاذ قرارات على البلاغات.",
    };
  }

  const parsed = transitionReportSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "بيانات قرار البلاغ غير صالحة.",
    };
  }

  const res = await transitionReportRecord(parsed.data);
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}
