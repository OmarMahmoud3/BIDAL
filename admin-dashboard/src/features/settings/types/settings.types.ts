import type { AdminRole } from "@/features/auth";

export interface AdminUserListItem {
  userId: string;
  fullName: string;
  role: AdminRole;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  deactivatedAt: string | null;
}

export interface AdminUsersListResult {
  items: AdminUserListItem[];
  activeSuperAdmins: number;
}

export type AuditOutcome = "success" | "failure" | "denied";

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  outcome: AuditOutcome;
  createdAt: string;
}

export interface AuditLogsListResult {
  items: AuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditLogFiltersInput {
  action?: string | null;
  entityType?: string | null;
  actorRole?: string | null;
  page?: number;
  pageSize?: number;
}

export type AdminSettingValueType = "boolean" | "integer" | "string";
export type AdminSettingCategory = "platform" | "moderation" | "notifications";

export interface AdminSettingItem {
  key: string;
  valueJson: boolean | number | string;
  valueType: AdminSettingValueType;
  category: AdminSettingCategory;
  labelAr: string;
  descriptionAr: string;
  updatedBy: string | null;
  updatedAt: string;
}
