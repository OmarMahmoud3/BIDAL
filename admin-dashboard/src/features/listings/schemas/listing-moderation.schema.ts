import { z } from "zod";

import { isValidUuid } from "@/lib/utils";

import {
  LISTING_STATUSES,
  MODERATION_TARGET_STATUSES,
  type AdminListingListFilters,
  type ListingStatus,
  type NormalizedListingListFilters,
} from "../types/listing.types";

const STATUS_SET = new Set<string>(LISTING_STATUSES);

export function isValidListingUuid(value: string | null | undefined): value is string {
  return isValidUuid(value);
}

export function isListingStatus(value: unknown): value is ListingStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function normalizeListingListFilters(
  input: AdminListingListFilters = {}
): NormalizedListingListFilters {
  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";
  const categoryId = isValidListingUuid(input.categoryId) ? input.categoryId.trim() : "";
  const rawStatus = typeof input.status === "string" ? input.status.trim() : "all";
  const status: ListingStatus | "all" = isListingStatus(rawStatus) ? rawStatus : "all";

  const parsedPage = Number.isFinite(input.page) ? Math.floor(Number(input.page)) : 1;
  const page = Math.max(1, parsedPage);

  const parsedSize = Number.isFinite(input.pageSize) ? Math.floor(Number(input.pageSize)) : 20;
  const pageSize = Math.min(50, Math.max(1, parsedSize));

  return {
    search,
    categoryId,
    status,
    page,
    pageSize,
  };
}

export const moderateListingSchema = z.object({
  listingId: z.string().uuid("معرّف الإعلان غير صالح."),
  newStatus: z.enum(MODERATION_TARGET_STATUSES, {
    error: "حالة الإشراف المحددة غير صالحة.",
  }),
  reason: z
    .string({ error: "سبب قرار الإشراف مطلوب." })
    .trim()
    .min(3, "يجب توضيح سبب قرار الإشراف (3 أحرف على الأقل).")
    .max(500, "سبب قرار الإشراف يجب ألا يتجاوز 500 حرف."),
  expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
});

export type ModerateListingInput = z.input<typeof moderateListingSchema>;
export type ValidatedModerateListingInput = z.output<typeof moderateListingSchema>;
