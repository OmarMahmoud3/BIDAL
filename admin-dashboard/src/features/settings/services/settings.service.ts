import { type AdminActionResult, AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  listAdminSettingsFromDb,
  listAdminUsersFromDb,
  listAuditLogsFromDb,
  updateAdminSettingInDb,
} from "../repositories/settings.repository";
import {
  normalizeAuditLogFilters,
  type UpdateAdminSettingInput,
  updateAdminSettingSchema,
} from "../schemas/settings.schema";
import type {
  AdminSettingItem,
  AdminUsersListResult,
  AuditLogFiltersInput,
  AuditLogsListResult,
} from "../types/settings.types";

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export async function listAdminUsers(): Promise<AdminActionResult<AdminUsersListResult>> {
  try {
    await requirePermission("admins.read");
    const client = await createSupabaseServerClient();
    const result = await listAdminUsersFromDb(client);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحميل قائمة المشرفين."),
    };
  }
}

export async function listAdminAuditLogs(
  filters: AuditLogFiltersInput = {}
): Promise<AdminActionResult<AuditLogsListResult>> {
  try {
    await requirePermission("audit_logs.read");
    const normalized = normalizeAuditLogFilters(filters);
    const client = await createSupabaseServerClient();
    const result = await listAuditLogsFromDb(client, normalized);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحميل سجل التدقيق الإداري."),
    };
  }
}

export async function listAdminSettings(): Promise<AdminActionResult<AdminSettingItem[]>> {
  try {
    await requirePermission("settings.read");
    const client = await createSupabaseServerClient();
    const result = await listAdminSettingsFromDb(client);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحميل إعدادات المنصة."),
    };
  }
}

export async function updateAdminSetting(
  rawInput: UpdateAdminSettingInput
): Promise<AdminActionResult<AdminSettingItem>> {
  try {
    await requirePermission("settings.manage");
    const parsed = updateAdminSettingSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "بيانات تحديث الإعداد غير صالحة.",
      };
    }

    const client = await createSupabaseServerClient();
    const updated = await updateAdminSettingInDb(client, parsed.data);
    return { ok: true, data: updated };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "OPERATION_FAILED",
      message: getErrorMessage(err, "تعذر تحديث الإعداد الإداري."),
    };
  }
}
