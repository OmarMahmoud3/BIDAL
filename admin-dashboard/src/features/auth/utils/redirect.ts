import type { AuthNotice, AuthNoticeReason } from "../types/auth.types";

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/**
 * Strictly sanitizes post-login redirect targets to prevent open redirects
 * and redirect loops.
 *
 * Rules:
 * - Only allows internal relative paths starting with a single `/`.
 * - Rejects protocol-relative (`//`), backslashes (`\`), schemes (`://`),
 *   control characters, `/login` (prevents loops), and `/api/` routes.
 */
export function sanitizeRedirectPath(candidate: string | null | undefined, fallback = "/"): string {
  if (!candidate || typeof candidate !== "string") {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    trimmed.includes("://") ||
    CONTROL_CHARS_RE.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://bidal.local");
    if (parsed.origin !== "http://bidal.local") {
      return fallback;
    }

    const pathname = parsed.pathname;
    if (
      pathname === "/login" ||
      pathname.startsWith("/login/") ||
      pathname === "/api" ||
      pathname.startsWith("/api/")
    ) {
      return fallback;
    }

    return `${pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

/**
 * Detects whether a request carries Supabase SSR auth cookies (`sb-*-auth-token*`)
 * to distinguish expired/invalidated sessions from fresh unauthenticated visits.
 */
export function hasSupabaseAuthCookie(cookies: ReadonlyArray<{ name: string }>): boolean {
  return cookies.some(
    (cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token")
  );
}

const AUTH_NOTICES: Record<AuthNoticeReason, AuthNotice> = {
  auth_required: {
    reason: "auth_required",
    variant: "info",
    title: "يتطلب تسجيل الدخول",
    description: "يرجى تسجيل الدخول للمتابعة إلى لوحة تحكم بِدَال.",
  },
  session_expired: {
    reason: "session_expired",
    variant: "warning",
    title: "انتهت صلاحية الجلسة",
    description: "انتهت جلستك الحالية أو لم تعد صالحة. يرجى تسجيل الدخول مرة أخرى للمتابعة.",
  },
  unauthorized: {
    reason: "unauthorized",
    variant: "error",
    title: "غير مصرح بالوصول",
    description: "تعذر التحقق من صلاحية الوصول إلى هذه الصفحة. يرجى تسجيل الدخول بحساب مخوّل.",
  },
  signed_out: {
    reason: "signed_out",
    variant: "success",
    title: "تم تسجيل الخروج بنجاح",
    description: "تم إنهاء جلستك على هذا المتصفح بأمان.",
  },
  config_missing: {
    reason: "config_missing",
    variant: "error",
    title: "إعدادات الاتصال غير مكتملة",
    description:
      "متغيرات بيئة Supabase غير مضبوطة في هذا الخادم. يرجى مراجعة إعدادات البيئة قبل تسجيل الدخول.",
  },
};

export function getAuthNotice(reason: string | null | undefined): AuthNotice | null {
  if (!reason) return null;
  if (reason in AUTH_NOTICES) {
    return AUTH_NOTICES[reason as AuthNoticeReason];
  }
  return null;
}

export function buildLoginRedirectUrl(reason: AuthNoticeReason, nextPath?: string | null): string {
  const params = new URLSearchParams();
  params.set("reason", reason);

  const safeNext = sanitizeRedirectPath(nextPath, "/");
  if (safeNext !== "/") {
    params.set("next", safeNext);
  }

  return `/login?${params.toString()}`;
}
