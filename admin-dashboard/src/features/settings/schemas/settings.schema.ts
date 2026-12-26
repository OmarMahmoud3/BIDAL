import { z } from "zod";

import type { AuditLogFiltersInput } from "../types/settings.types";

export const ALLOWED_SETTING_KEYS = [
  "maintenance_mode",
  "new_registrations_enabled",
  "new_listings_enabled",
  "max_images_per_listing",
  "notification_rate_limit_per_15m",
  "support_contact_email",
] as const;

export const updateAdminSettingSchema = z.object({
  key: z.enum(ALLOWED_SETTING_KEYS),
  valueJson: z.union([z.boolean(), z.number().int(), z.string().trim().min(3).max(120)]),
  reason: z
    .string()
    .trim()
    .min(3, "يرجى إدخال سبب واضح للتعديل (3 أحرف على الأقل).")
    .max(300, "سبب التعديل يجب ألا يتجاوز 300 حرف."),
});

export type UpdateAdminSettingInput = z.infer<typeof updateAdminSettingSchema>;

export interface NormalizedAuditLogFilters {
  action: string | null;
  entityType: string | null;
  actorRole: string | null;
  page: number;
  pageSize: number;
}

export function normalizeAuditLogFilters(input: AuditLogFiltersInput): NormalizedAuditLogFilters {
  const rawPage = Number.isFinite(input.page) ? Math.floor(input.page as number) : 1;
  const rawSize = Number.isFinite(input.pageSize) ? Math.floor(input.pageSize as number) : 20;

  return {
    action: input.action?.trim() ? input.action.trim() : null,
    entityType: input.entityType?.trim() ? input.entityType.trim() : null,
    actorRole: input.actorRole?.trim() ? input.actorRole.trim() : null,
    page: Math.max(1, rawPage),
    pageSize: Math.min(50, Math.max(1, rawSize)),
  };
}
