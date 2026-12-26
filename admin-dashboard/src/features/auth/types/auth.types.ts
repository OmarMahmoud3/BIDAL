import type { AdminPermission, AdminRole } from "../domain/permissions";

export type AuthNoticeReason =
  "auth_required" | "session_expired" | "unauthorized" | "signed_out" | "config_missing";

export interface AuthNotice {
  reason: AuthNoticeReason;
  variant: "info" | "warning" | "error" | "success";
  title: string;
  description: string;
}

/**
 * Minimal, non-sensitive summary of a verified Supabase Auth identity.
 * Contains NO session tokens, refresh tokens, or client-asserted roles.
 */
export interface AuthenticatedUserSummary {
  id: string;
  email: string;
  lastSignInAt: string | null;
}

/**
 * Server-verified active administrator context resolved strictly from
 * PostgreSQL (`public.get_my_admin_context()`), never from client metadata.
 */
export interface AdminContext {
  userId: string;
  email: string;
  lastSignInAt: string | null;
  role: AdminRole;
  isActive: true;
  permissions: readonly AdminPermission[];
}

export type AuthorizationErrorCode =
  "CONFIG_MISSING" | "UNAUTHENTICATED" | "FORBIDDEN_NOT_ADMIN" | "FORBIDDEN_MISSING_PERMISSION";

export class AuthorizationError extends Error {
  readonly code: AuthorizationErrorCode;
  readonly httpStatus: 401 | 403 | 503;

  constructor(code: AuthorizationErrorCode, message: string, httpStatus: 401 | 403 | 503) {
    super(message);
    this.name = "AuthorizationError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type AdminActionResult<T> =
  | {
      ok: true;
      data: T;
    }
  | {
      ok: false;
      code: AuthorizationErrorCode | "VALIDATION_ERROR" | "OPERATION_FAILED";
      message: string;
    };

export interface LoginFieldErrors {
  email?: string;
  password?: string;
}

export type LoginActionResult =
  | {
      ok: true;
      redirectTo: string;
    }
  | {
      ok: false;
      message: string;
      fieldErrors?: LoginFieldErrors;
    };
