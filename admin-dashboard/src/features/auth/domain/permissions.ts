export const ADMIN_ROLES = ["super_admin", "moderator", "support", "analyst"] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "مدير عام (Super Admin)",
  moderator: "مشرف محتوى (Moderator)",
  support: "دعم فني (Support)",
  analyst: "محلل بيانات (Analyst)",
};

export const ADMIN_PERMISSIONS = [
  "overview.read",
  "analytics.read",
  "users.read",
  "users.suspend",
  "listings.read",
  "listings.moderate",
  "categories.read",
  "categories.manage",
  "reports.read",
  "reports.resolve",
  "transactions.read",
  "ratings.read",
  "notifications.send",
  "admins.read",
  "admins.manage",
  "audit_logs.read",
  "settings.read",
  "settings.manage",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

/**
 * Compile-time reference of the approved 4-role x 18-permission matrix.
 *
 * Security note:
 * - Runtime authorization ALWAYS resolves permissions from PostgreSQL
 *   (`public.get_my_admin_context()`), never from client-supplied roles.
 * - `messages.read` is intentionally absent and denied for all roles.
 */
export const ROLE_PERMISSIONS_MATRIX: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: [...ADMIN_PERMISSIONS],
  moderator: [
    "overview.read",
    "users.read",
    "users.suspend",
    "listings.read",
    "listings.moderate",
    "categories.read",
    "reports.read",
    "reports.resolve",
    "transactions.read",
    "ratings.read",
    "notifications.send",
  ],
  support: [
    "overview.read",
    "users.read",
    "listings.read",
    "categories.read",
    "reports.read",
    "transactions.read",
    "ratings.read",
    "notifications.send",
  ],
  analyst: ["overview.read", "analytics.read", "categories.read"],
};

const ROLE_SET = new Set<string>(ADMIN_ROLES);
const PERMISSION_SET = new Set<string>(ADMIN_PERMISSIONS);

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && ROLE_SET.has(value);
}

export function isAdminPermission(value: unknown): value is AdminPermission {
  return typeof value === "string" && PERMISSION_SET.has(value);
}

export function hasPermission(
  permissions: ReadonlyArray<AdminPermission>,
  required: AdminPermission
): boolean {
  return permissions.includes(required);
}

export function hasAnyPermission(
  permissions: ReadonlyArray<AdminPermission>,
  required: ReadonlyArray<AdminPermission>
): boolean {
  if (required.length === 0) return false;
  return required.some((permission) => permissions.includes(permission));
}
