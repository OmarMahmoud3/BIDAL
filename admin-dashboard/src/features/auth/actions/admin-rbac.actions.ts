"use server";

import { revalidatePath } from "next/cache";

import {
  upsertAdminUserRecord,
  type ManagedAdminRecord,
} from "../repositories/admin-users.repository";
import { manageAdminUserSchema, type ManageAdminUserInput } from "../schemas/admin-manage.schema";
import { withAdminPermission } from "../services/authorization.service";
import type { AdminActionResult } from "../types/auth.types";

/**
 * Audited Server Action to assign, update, or deactivate another administrator.
 *
 * Security:
 * - Enforces `admins.manage` on the server via `withAdminPermission`.
 * - Rejects self-modification both in Next.js and inside PostgreSQL RPC.
 * - Delegates mutation + advisory lock + atomic audit log to `public.admin_manage_admin_user`.
 */
export const manageAdminUserAction: (
  input: ManageAdminUserInput
) => Promise<AdminActionResult<ManagedAdminRecord>> = withAdminPermission(
  "admins.manage",
  async (admin, rawInput) => {
    const parsed = manageAdminUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "بيانات تعديل المشرف غير صالحة.",
      };
    }

    if (parsed.data.targetUserId === admin.userId) {
      return {
        ok: false,
        code: "FORBIDDEN_MISSING_PERMISSION",
        message: "لا يُسمح للمشرف بتعديل دوره أو حالة تفعيله بنفسه.",
      };
    }

    const result = await upsertAdminUserRecord(parsed.data);
    if (!result.ok) {
      return {
        ok: false,
        code: "OPERATION_FAILED",
        message: result.error.messageAr,
      };
    }

    revalidatePath("/", "layout");

    return {
      ok: true,
      data: result.data,
    };
  }
);
