import type { SupabaseClient } from "@supabase/supabase-js";

import { isAdminRole } from "@/features/auth";
import type { Database, Json } from "@/lib/supabase";
import { normalizeSupabaseError } from "@/lib/supabase";

import type {
  NormalizedAuditLogFilters,
  UpdateAdminSettingInput,
} from "../schemas/settings.schema";
import type {
  AdminSettingCategory,
  AdminSettingItem,
  AdminSettingValueType,
  AdminUserListItem,
  AdminUsersListResult,
  AuditLogItem,
  AuditLogsListResult,
  AuditOutcome,
} from "../types/settings.types";

type AdminDbClient = SupabaseClient<Database>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asOutcome(value: unknown): AuditOutcome {
  if (value === "success" || value === "failure" || value === "denied") {
    return value;
  }
  return "success";
}

function asValueType(value: unknown): AdminSettingValueType {
  if (value === "boolean" || value === "integer" || value === "string") {
    return value;
  }
  return "string";
}

function asCategory(value: unknown): AdminSettingCategory {
  if (value === "platform" || value === "moderation" || value === "notifications") {
    return value;
  }
  return "platform";
}

function parseSettingItem(row: Record<string, unknown>): AdminSettingItem {
  const rawVal = row.value_json;
  const valueJson: boolean | number | string =
    typeof rawVal === "boolean" || typeof rawVal === "number" || typeof rawVal === "string"
      ? rawVal
      : "";

  return {
    key: asString(row.key),
    valueJson,
    valueType: asValueType(row.value_type),
    category: asCategory(row.category),
    labelAr: asString(row.label_ar),
    descriptionAr: asString(row.description_ar),
    updatedBy: asNullableString(row.updated_by),
    updatedAt: asString(row.updated_at),
  };
}

export async function listAdminUsersFromDb(client: AdminDbClient): Promise<AdminUsersListResult> {
  const { data, error } = await client.rpc("admin_list_admin_users");
  if (error) {
    throw new Error(normalizeSupabaseError(error).messageAr);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    return { items: [], activeSuperAdmins: 0 };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items: AdminUserListItem[] = rawItems.filter(isRecord).map((row) => ({
    userId: asString(row.user_id),
    fullName: asString(row.full_name, "مشرف"),
    role: isAdminRole(row.role) ? row.role : "analyst",
    isActive: row.is_active === true,
    createdBy: asNullableString(row.created_by),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    deactivatedAt: asNullableString(row.deactivated_at),
  }));

  return {
    items,
    activeSuperAdmins: asNumber(payload.active_super_admins),
  };
}

export async function listAuditLogsFromDb(
  client: AdminDbClient,
  filters: NormalizedAuditLogFilters
): Promise<AuditLogsListResult> {
  const { data, error } = await client.rpc("admin_list_audit_logs", {
    p_action: filters.action ?? undefined,
    p_entity_type: filters.entityType ?? undefined,
    p_actor_role: filters.actorRole ?? undefined,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });

  if (error) {
    throw new Error(normalizeSupabaseError(error).messageAr);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    return { items: [], total: 0, page: filters.page, pageSize: filters.pageSize };
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const items: AuditLogItem[] = rawItems.filter(isRecord).map((row) => ({
    id: asString(row.id),
    actorId: asNullableString(row.actor_id),
    actorRole: asString(row.actor_role),
    action: asString(row.action),
    entityType: asString(row.entity_type),
    entityId: asNullableString(row.entity_id),
    reason: asNullableString(row.reason),
    metadata: isRecord(row.metadata) ? row.metadata : {},
    outcome: asOutcome(row.outcome),
    createdAt: asString(row.created_at),
  }));

  return {
    items,
    total: asNumber(payload.total),
    page: asNumber(payload.page, filters.page),
    pageSize: asNumber(payload.page_size, filters.pageSize),
  };
}

export async function listAdminSettingsFromDb(client: AdminDbClient): Promise<AdminSettingItem[]> {
  const { data, error } = await client.rpc("admin_list_settings");
  if (error) {
    throw new Error(normalizeSupabaseError(error).messageAr);
  }

  const payload: unknown = data;
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload.filter(isRecord).map(parseSettingItem);
}

export async function updateAdminSettingInDb(
  client: AdminDbClient,
  input: UpdateAdminSettingInput
): Promise<AdminSettingItem> {
  const { data, error } = await client.rpc("admin_update_setting", {
    p_key: input.key,
    p_value_json: input.valueJson as Json,
    p_reason: input.reason,
  });

  if (error) {
    throw new Error(normalizeSupabaseError(error).messageAr);
  }

  const payload: unknown = data;
  if (!isRecord(payload)) {
    throw new Error("استجابة غير متوقعة أثناء تحديث الإعداد الإداري.");
  }

  return parseSettingItem(payload);
}
