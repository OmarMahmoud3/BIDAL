import { z } from "zod";

import {
  USER_ACCOUNT_STATUSES,
  type AdminUserListFilters,
  type NormalizedUserListFilters,
  type UserAccountStatus,
} from "../types/user.types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_SET = new Set<string>(USER_ACCOUNT_STATUSES);

export function isValidUserUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function isUserAccountStatus(value: unknown): value is UserAccountStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function normalizeUserListFilters(
  input: AdminUserListFilters = {}
): NormalizedUserListFilters {
  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";
  const rawStatus = typeof input.status === "string" ? input.status.trim() : "all";
  const status: UserAccountStatus | "all" = isUserAccountStatus(rawStatus) ? rawStatus : "all";
  const governorate =
    typeof input.governorate === "string" ? input.governorate.trim().slice(0, 80) : "";

  const parsedPage = Number.isFinite(input.page) ? Math.floor(Number(input.page)) : 1;
  const page = Math.max(1, parsedPage);

  const parsedSize = Number.isFinite(input.pageSize) ? Math.floor(Number(input.pageSize)) : 20;
  const pageSize = Math.min(50, Math.max(1, parsedSize));

  return {
    search,
    status,
    governorate,
    page,
    pageSize,
  };
}

export const setUserAccountStatusSchema = z.object({
  targetUserId: z.string().uuid("معرّف المستخدم غير صالح."),
  status: z.enum(USER_ACCOUNT_STATUSES, {
    error: "حالة الحساب المحددة غير صالحة.",
  }),
  reason: z
    .string({ error: "سبب الإجراء مطلوب." })
    .trim()
    .min(3, "يجب توضيح سبب الإجراء (3 أحرف على الأقل).")
    .max(500, "سبب الإجراء يجب ألا يتجاوز 500 حرف."),
});

export type SetUserAccountStatusInput = z.input<typeof setUserAccountStatusSchema>;
export type ValidatedSetUserAccountStatusInput = z.output<typeof setUserAccountStatusSchema>;
