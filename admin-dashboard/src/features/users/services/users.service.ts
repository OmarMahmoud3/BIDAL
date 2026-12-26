import { AuthorizationError, type AdminActionResult } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

import {
  fetchAdminUserDetail,
  fetchAdminUsersList,
  updateUserAccountStatus,
} from "../repositories/users.repository";
import {
  isValidUserUuid,
  normalizeUserListFilters,
  setUserAccountStatusSchema,
  type SetUserAccountStatusInput,
} from "../schemas/user-moderation.schema";
import type {
  AdminUserDetail,
  AdminUserListFilters,
  PaginatedUsersResult,
  UpdatedUserStatusResult,
} from "../types/user.types";

/**
 * Lists users for administration. Strictly requires `users.read`.
 */
export async function listAdminUsers(
  rawFilters: AdminUserListFilters = {}
): Promise<AdminActionResult<PaginatedUsersResult>> {
  try {
    await requirePermission("users.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض قائمة المستخدمين.",
    };
  }

  const filters = normalizeUserListFilters(rawFilters);
  const res = await fetchAdminUsersList(filters);

  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Fetches a single user's administrative profile & activity summary.
 * Strictly requires `users.read`.
 */
export async function getAdminUserDetail(
  userId: string
): Promise<AdminActionResult<AdminUserDetail | null>> {
  try {
    await requirePermission("users.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض تفاصيل المستخدم.",
    };
  }

  if (!isValidUserUuid(userId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "معرّف المستخدم غير صالح.",
    };
  }

  const res = await fetchAdminUserDetail(userId.trim());
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Suspends, bans, or restores a user account with mandatory reason and atomic audit log.
 * Strictly requires `users.suspend` (separate from `users.read`; support agents denied).
 */
export async function moderateUserAccountStatus(
  rawInput: SetUserAccountStatusInput
): Promise<AdminActionResult<UpdatedUserStatusResult>> {
  let adminUserId: string;

  try {
    const admin = await requirePermission("users.suspend");
    adminUserId = admin.userId;
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية إيقاف أو استعادة حسابات المستخدمين.",
    };
  }

  const parsed = setUserAccountStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "بيانات الإجراء غير صالحة.",
    };
  }

  if (parsed.data.targetUserId === adminUserId) {
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا يمكن للمشرف إيقاف أو حظر حسابه الشخصي.",
    };
  }

  const res = await updateUserAccountStatus(parsed.data);
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}
