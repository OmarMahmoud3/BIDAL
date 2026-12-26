import { SupabaseConfigError } from "./env";

export type SupabaseErrorCategory =
  | "config"
  | "auth"
  | "permission"
  | "not_found"
  | "conflict"
  | "validation"
  | "network"
  | "unknown";

export interface NormalizedSupabaseError {
  category: SupabaseErrorCategory;
  code: string | null;
  status: number | null;
  messageAr: string;
}

export type SupabaseResult<T> =
  { ok: true; data: T } | { ok: false; error: NormalizedSupabaseError };

interface RawErrorShape {
  code?: unknown;
  status?: unknown;
  message?: unknown;
}

function readErrorMeta(error: unknown): {
  code: string | null;
  status: number | null;
  rawMessage: string;
} {
  if (!error || typeof error !== "object") {
    return { code: null, status: null, rawMessage: "" };
  }
  const err = error as RawErrorShape;
  return {
    code: typeof err.code === "string" ? err.code : null,
    status: typeof err.status === "number" ? err.status : null,
    rawMessage: typeof err.message === "string" ? err.message : "",
  };
}

/**
 * Normalizes Supabase Auth / PostgREST / PostgreSQL errors into safe Arabic messages.
 * Never returns raw JWTs, SQL stack traces, or sensitive internals.
 */
export function normalizeSupabaseError(error: unknown): NormalizedSupabaseError {
  if (error instanceof SupabaseConfigError) {
    return {
      category: "config",
      code: error.code,
      status: 500,
      messageAr: "إعدادات الاتصال بقاعدة البيانات غير مكتملة على الخادم.",
    };
  }

  const { code, status, rawMessage } = readErrorMeta(error);
  const lower = rawMessage.toLowerCase();

  if (status === 401 || code === "PGRST301" || lower.includes("jwt")) {
    return {
      category: "auth",
      code,
      status: status ?? 401,
      messageAr: "انتهت الجلسة أو لم يتم تسجيل الدخول. يرجى تسجيل الدخول مجددًا.",
    };
  }

  if (
    status === 403 ||
    code === "42501" ||
    lower.includes("row-level security") ||
    lower.includes("permission denied")
  ) {
    return {
      category: "permission",
      code,
      status: status ?? 403,
      messageAr: "لا تملك الصلاحية اللازمة لتنفيذ هذا الإجراء.",
    };
  }

  if (status === 404 || code === "PGRST116") {
    return {
      category: "not_found",
      code,
      status: status ?? 404,
      messageAr: "العنصر المطلوب غير موجود أو لم يعد متاحًا.",
    };
  }

  if (code === "23505" || status === 409) {
    return {
      category: "conflict",
      code,
      status: status ?? 409,
      messageAr: "توجد بيانات مطابقة مسجلة بالفعل.",
    };
  }

  if (code === "22P02" || code === "23503" || code === "23514" || status === 400) {
    return {
      category: "validation",
      code,
      status: status ?? 400,
      messageAr: "البيانات المُرسلة غير صالحة. يرجى مراجعة المدخلات.",
    };
  }

  if (lower.includes("fetch failed") || lower.includes("network")) {
    return {
      category: "network",
      code,
      status,
      messageAr: "تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.",
    };
  }

  return {
    category: "unknown",
    code,
    status,
    messageAr: "حدث خطأ غير متوقع أثناء معالجة الطلب. يرجى المحاولة لاحقًا.",
  };
}
