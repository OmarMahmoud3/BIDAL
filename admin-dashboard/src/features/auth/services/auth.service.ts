import { cookies } from "next/headers";

import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signOutServerSessionLocal } from "@/lib/supabase/session";

import { isAdminRole } from "../domain/permissions";
import { loginSchema, type LoginFormValues } from "../schemas/login.schema";
import type {
  AuthenticatedUserSummary,
  LoginActionResult,
  LoginFieldErrors,
} from "../types/auth.types";
import { hasSupabaseAuthCookie, sanitizeRedirectPath } from "../utils/redirect";
import { requireAuthenticatedUser } from "./authorization.service";

function mapAuthErrorToArabic(message: string, status?: number): string {
  const lower = message.toLowerCase();

  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid_credentials") ||
    lower.includes("invalid email or password")
  ) {
    return "بيانات الدخول غير صحيحة. يرجى التحقق من البريد الإلكتروني وكلمة المرور.";
  }

  if (lower.includes("email not confirmed")) {
    return "لم يتم تأكيد البريد الإلكتروني لهذا الحساب بعد.";
  }

  if (status === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return "تم تسجيل عدة محاولات متتالية. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.";
  }

  if (lower.includes("network") || lower.includes("fetch failed")) {
    return "تعذر الاتصال بخدمة المصادقة حاليًا. يرجى التحقق من الاتصال والمحاولة لاحقًا.";
  }

  return "تعذر إتمام تسجيل الدخول في الوقت الحالي. يرجى المحاولة مرة أخرى.";
}

/**
 * Backward-compatible alias for `requireAuthenticatedUser({ redirectOnFailure: true })`.
 */
export async function requireAuthenticatedSession(
  returnToPath?: string
): Promise<AuthenticatedUserSummary> {
  return requireAuthenticatedUser({
    redirectOnFailure: true,
    returnToPath,
  });
}

/**
 * Authenticates an email/password pair on the server via Supabase Auth SSR cookies
 * and verifies active administrator status against PostgreSQL (`get_my_admin_context`).
 *
 * Security:
 * - Validates input via Zod on the server.
 * - Clears any stale local auth cookie prior to issuing a fresh session (prevents session fixation).
 * - Immediately signs out locally (`scope: "local"`) if the account is NOT an active admin.
 * - Never grants admin privileges during login and never trusts `user_metadata`.
 */
export async function authenticateWithPassword(
  rawInput: LoginFormValues
): Promise<LoginActionResult> {
  const parsed = loginSchema.safeParse(rawInput);

  if (!parsed.success) {
    const fieldErrors: LoginFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "email" && !fieldErrors.email) {
        fieldErrors.email = issue.message;
      } else if (field === "password" && !fieldErrors.password) {
        fieldErrors.password = issue.message;
      }
    }

    return {
      ok: false,
      message: "يرجى تصحيح الحقول المطلوبة قبل المتابعة.",
      fieldErrors,
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "إعدادات اتصال Supabase غير مكتملة على الخادم. يرجى مراجعة متغيرات البيئة.",
    };
  }

  const { email, password, next } = parsed.data;
  const safeRedirectTo = sanitizeRedirectPath(next, "/");

  try {
    const cookieStore = await cookies();
    const hadExistingAuthCookie = hasSupabaseAuthCookie(cookieStore.getAll());
    const supabase = await createSupabaseServerClient();

    // Prevent stale/fixed local sessions from persisting across sign-in attempts
    if (hadExistingAuthCookie) {
      await supabase.auth.signOut({ scope: "local" });
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return {
        ok: false,
        message: mapAuthErrorToArabic(error?.message ?? "auth_failed", error?.status),
      };
    }

    // Verify active admin identity strictly from PostgreSQL (deny by default)
    const { data: adminRows, error: adminError } = await supabase.rpc("get_my_admin_context");
    const adminRow = Array.isArray(adminRows) ? adminRows[0] : null;
    const isVerifiedAdmin =
      !adminError &&
      adminRow !== null &&
      adminRow !== undefined &&
      adminRow.is_active === true &&
      isAdminRole(adminRow.role);

    if (!isVerifiedAdmin) {
      await supabase.auth.signOut({ scope: "local" });
      return {
        ok: false,
        message: "هذا الحساب غير مصرح له بدخول لوحة إدارة بِدَال.",
      };
    }

    return {
      ok: true,
      redirectTo: safeRedirectTo,
    };
  } catch {
    return {
      ok: false,
      message: "حدث خطأ غير متوقع أثناء تسجيل الدخول. يرجى المحاولة مرة أخرى.",
    };
  }
}

/**
 * Terminates the current local SSR session cleanly (`scope: "local"`).
 */
export async function terminateCurrentSession(): Promise<void> {
  await signOutServerSessionLocal();
}
