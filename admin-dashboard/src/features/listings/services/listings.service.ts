import { AuthorizationError, type AdminActionResult } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

import {
  fetchAdminListingDetail,
  fetchAdminListingsList,
  moderateListingRecord,
} from "../repositories/listings.repository";
import {
  isValidListingUuid,
  moderateListingSchema,
  normalizeListingListFilters,
  type ModerateListingInput,
} from "../schemas/listing-moderation.schema";
import type {
  AdminListingDetail,
  AdminListingListFilters,
  ModeratedListingResult,
  PaginatedListingsResult,
} from "../types/listing.types";

export async function listAdminListings(
  rawFilters: AdminListingListFilters = {}
): Promise<AdminActionResult<PaginatedListingsResult>> {
  try {
    await requirePermission("listings.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض قائمة الإعلانات.",
    };
  }

  const filters = normalizeListingListFilters(rawFilters);
  const res = await fetchAdminListingsList(filters);

  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

export async function getAdminListingDetail(
  listingId: string
): Promise<AdminActionResult<AdminListingDetail | null>> {
  try {
    await requirePermission("listings.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض تفاصيل الإعلان.",
    };
  }

  if (!isValidListingUuid(listingId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "معرّف الإعلان غير صالح.",
    };
  }

  const res = await fetchAdminListingDetail(listingId.trim());
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Moderates a listing status (reject/archive/restore) with mandatory reason,
 * optimistic concurrency check, and atomic audit log. Requires `listings.moderate`.
 */
export async function moderateAdminListing(
  rawInput: ModerateListingInput
): Promise<AdminActionResult<ModeratedListingResult>> {
  try {
    await requirePermission("listings.moderate");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية الإشراف على الإعلانات.",
    };
  }

  const parsed = moderateListingSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "بيانات قرار الإشراف غير صالحة.",
    };
  }

  const res = await moderateListingRecord(parsed.data);
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}
