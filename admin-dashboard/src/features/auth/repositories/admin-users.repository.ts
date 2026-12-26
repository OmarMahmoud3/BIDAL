import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { isAdminRole, type AdminRole } from "../domain/permissions";
import type { ValidatedManageAdminUserInput } from "../schemas/admin-manage.schema";

export interface ManagedAdminRecord {
  userId: string;
  role: AdminRole;
  isActive: boolean;
  updatedAt: string;
}

/**
 * Executes the audited PostgreSQL RPC `public.admin_manage_admin_user`.
 * Must ONLY be invoked behind `requirePermission("admins.manage")`.
 */
export async function upsertAdminUserRecord(
  input: ValidatedManageAdminUserInput
): Promise<SupabaseResult<ManagedAdminRecord>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_manage_admin_user", {
      p_target_user_id: input.targetUserId,
      p_role: input.role,
      p_is_active: input.isActive,
      p_reason: input.reason,
    });

    if (error) {
      return {
        ok: false,
        error: normalizeSupabaseError(error),
      };
    }

    const row = Array.isArray(data) ? data[0] : null;
    if (!row || !isAdminRole(row.role)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_RPC_RESPONSE",
          status: null,
          messageAr: "لم تُعد قاعدة البيانات نتيجة صالحة لعملية إدارة المشرف.",
        },
      };
    }

    return {
      ok: true,
      data: {
        userId: row.user_id,
        role: row.role,
        isActive: row.is_active,
        updatedAt: row.updated_at,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: normalizeSupabaseError(err),
    };
  }
}
