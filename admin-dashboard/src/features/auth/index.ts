export { LoginForm } from "./components/login-form";
export { LogoutButton } from "./components/logout-button";
export {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_LABELS,
  ADMIN_ROLES,
  hasAnyPermission,
  hasPermission,
  isAdminPermission,
  isAdminRole,
  ROLE_PERMISSIONS_MATRIX,
  type AdminPermission,
  type AdminRole,
} from "./domain/permissions";
export {
  manageAdminUserSchema,
  type ManageAdminUserInput,
  type ValidatedManageAdminUserInput,
} from "./schemas/admin-manage.schema";
export {
  loginSchema,
  type LoginFormValues,
  type ValidatedLoginInput,
} from "./schemas/login.schema";
export {
  AuthorizationError,
  type AdminActionResult,
  type AdminContext,
  type AuthenticatedUserSummary,
  type AuthNotice,
  type AuthNoticeReason,
  type AuthorizationErrorCode,
  type LoginActionResult,
  type LoginFieldErrors,
} from "./types/auth.types";
export {
  buildLoginRedirectUrl,
  getAuthNotice,
  hasSupabaseAuthCookie,
  sanitizeRedirectPath,
} from "./utils/redirect";
