import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedServerUser, signOutServerSessionLocal } from "@/lib/supabase/session";

import {
  hasAnyPermission,
  hasPermission,
  isAdminPermission,
  isAdminRole,
  type AdminPermission,
} from "../domain/permissions";
import {
  AuthorizationError,
  type AdminActionResult,
  type AdminContext,
  type AuthenticatedUserSummary,
} from "../types/auth.types";
import { buildLoginRedirectUrl, hasSupabaseAuthCookie } from "../utils/redirect";

export interface RequireAuthOptions {
  /**
   * When true (for Server Component layouts/pages), redirects to `/login`
   * instead of throwing `AuthorizationError`. Defaults to false (API/Actions).
   */
  redirectOnFailure?: boolean;
  returnToPath?: string;
}

/**
 * Verifies the caller's Supabase Auth identity on the server (`auth.getUser()`).
 * Does NOT grant or assume admin privileges.
 */
export async function requireAuthenticatedUser(
  options: RequireAuthOptions = {}
): Promise<AuthenticatedUserSummary> {
  const { redirectOnFailure = false, returnToPath } = options;

  if (!isSupabaseConfigured()) {
    if (redirectOnFailure) {
      redirect(buildLoginRedirectUrl("config_missing", returnToPath));
    }
    throw new AuthorizationError(
      "CONFIG_MISSING",
      "إعدادات الاتصال بقاعدة البيانات غير مكتملة على الخادم.",
      503
    );
  }

  const cookieStore = await cookies();
  const hadAuthCookie = hasSupabaseAuthCookie(cookieStore.getAll());

  const sessionResult = await getVerifiedServerUser();
  if (!sessionResult.ok || !sessionResult.data.user) {
    if (redirectOnFailure) {
      const reason = hadAuthCookie ? "session_expired" : "auth_required";
      redirect(buildLoginRedirectUrl(reason, returnToPath));
    }
    throw new AuthorizationError(
      "UNAUTHENTICATED",
      "يجب تسجيل الدخول أولًا للوصول إلى هذا المورد.",
      401
    );
  }

  const { user } = sessionResult.data;

  return {
    id: user.id,
    email: user.email ?? "",
    lastSignInAt: user.last_sign_in_at ?? null,
  };
}

/**
 * Resolves the caller's active admin role and granular permissions strictly from
 * PostgreSQL (`public.get_my_admin_context()`). Never reads `user_metadata` or
 * client-supplied role values. Returns `null` if not an active admin (deny by default).
 */
export async function getVerifiedAdminContext(): Promise<AdminContext | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const sessionResult = await getVerifiedServerUser();
  if (!sessionResult.ok || !sessionResult.data.user) {
    return null;
  }

  const user = sessionResult.data.user;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_my_admin_context");

  if (error || !Array.isArray(data) || data.length === 0) {
    return null;
  }

  const row = data[0];
  if (!row || row.is_active !== true || !isAdminRole(row.role)) {
    return null;
  }

  // Defense-in-depth: filter permissions through the strict allowlist (never messages.read)
  const verifiedPermissions = Array.isArray(row.permissions)
    ? row.permissions.filter((p): p is AdminPermission => isAdminPermission(p))
    : [];

  return {
    userId: user.id,
    email: user.email ?? "",
    lastSignInAt: user.last_sign_in_at ?? null,
    role: row.role,
    isActive: true,
    permissions: verifiedPermissions,
  };
}

/**
 * Enforces that the caller is both authenticated AND an active administrator in
 * `public.admin_users`. Deny by default.
 */
export async function requireAdmin(options: RequireAuthOptions = {}): Promise<AdminContext> {
  const { redirectOnFailure = false, returnToPath } = options;

  // Step 1: Verify Supabase Auth identity
  await requireAuthenticatedUser(options);

  // Step 2: Verify active admin status strictly against PostgreSQL
  const adminContext = await getVerifiedAdminContext();
  if (!adminContext) {
    if (redirectOnFailure) {
      await signOutServerSessionLocal();
      redirect(buildLoginRedirectUrl("unauthorized", returnToPath));
    }
    throw new AuthorizationError(
      "FORBIDDEN_NOT_ADMIN",
      "هذا الحساب غير مصرح له بالوصول إلى لوحة الإدارة.",
      403
    );
  }

  return adminContext;
}

/**
 * Enforces that the caller is an active administrator holding the exact
 * granular `permission`. Deny by default.
 */
export async function requirePermission(
  permission: AdminPermission,
  options: RequireAuthOptions = {}
): Promise<AdminContext> {
  const admin = await requireAdmin(options);

  if (!hasPermission(admin.permissions, permission)) {
    throw new AuthorizationError(
      "FORBIDDEN_MISSING_PERMISSION",
      "لا تملك الصلاحية المطلوبة لتنفيذ هذا الإجراء.",
      403
    );
  }

  return admin;
}

/**
 * Enforces that the caller is an active administrator holding at least one
 * permission from `permissions`. Empty permission arrays deny by default.
 */
export async function requireAnyPermission(
  permissions: ReadonlyArray<AdminPermission>,
  options: RequireAuthOptions = {}
): Promise<AdminContext> {
  const admin = await requireAdmin(options);

  if (!hasAnyPermission(admin.permissions, permissions)) {
    throw new AuthorizationError(
      "FORBIDDEN_MISSING_PERMISSION",
      "لا تملك أيًا من الصلاحيات المطلوبة لتنفيذ هذا الإجراء.",
      403
    );
  }

  return admin;
}

/**
 * Reusable server-side wrapper for administrative Server Actions / use cases.
 * Always validates `requirePermission(permission)` BEFORE invoking `handler`.
 */
export function withAdminPermission<TInput, TOutput>(
  permission: AdminPermission,
  handler: (admin: AdminContext, input: TInput) => Promise<AdminActionResult<TOutput>>
): (input: TInput) => Promise<AdminActionResult<TOutput>> {
  return async (input: TInput): Promise<AdminActionResult<TOutput>> => {
    try {
      const admin = await requirePermission(permission);
      return await handler(admin, input);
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
        code: "OPERATION_FAILED",
        message: "حدث خطأ غير متوقع أثناء تنفيذ الإجراء الإداري.",
      };
    }
  };
}

/**
 * Reusable server-side wrapper requiring any one of the specified permissions.
 */
export function withAdminAnyPermission<TInput, TOutput>(
  permissions: ReadonlyArray<AdminPermission>,
  handler: (admin: AdminContext, input: TInput) => Promise<AdminActionResult<TOutput>>
): (input: TInput) => Promise<AdminActionResult<TOutput>> {
  return async (input: TInput): Promise<AdminActionResult<TOutput>> => {
    try {
      const admin = await requireAnyPermission(permissions);
      return await handler(admin, input);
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
        code: "OPERATION_FAILED",
        message: "حدث خطأ غير متوقع أثناء تنفيذ الإجراء الإداري.",
      };
    }
  };
}
