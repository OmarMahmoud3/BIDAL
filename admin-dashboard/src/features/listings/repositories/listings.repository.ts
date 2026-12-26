import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  isListingStatus,
  type ValidatedModerateListingInput,
} from "../schemas/listing-moderation.schema";
import type {
  AdminListingDetail,
  AdminListingListItem,
  CategoryFilterOption,
  ListingImageItem,
  ListingModerationEvent,
  ListingStatus,
  ModeratedListingResult,
  NormalizedListingListFilters,
  PaginatedListingsResult,
} from "../types/listing.types";
import { buildListingImageUrl } from "../utils/listing-helpers";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asListingStatus(value: unknown): ListingStatus {
  return isListingStatus(value) ? value : "draft";
}

function parseListItem(row: JsonRecord): AdminListingListItem {
  const sellerObj = isRecord(row.seller) ? row.seller : {};
  const primaryImagePath = asNullableString(row.primary_image_path);

  return {
    id: asString(row.id),
    title: asString(row.title, "إعلان بدون عنوان"),
    categoryId: asString(row.category_id),
    categoryNameAr: asString(row.category_name_ar, "غير مصنف"),
    listingMode: asString(row.listing_mode, "sale"),
    priceEgp: asNullableNumber(row.price_egp),
    currency: asString(row.currency, "EGP"),
    itemCondition: asString(row.item_condition, "good"),
    governorate: asString(row.governorate, "غير محدد"),
    city: asNullableString(row.city),
    status: asListingStatus(row.status),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    primaryImagePath,
    primaryImageUrl: buildListingImageUrl(primaryImagePath),
    seller: {
      id: asString(sellerObj.id),
      fullName: asString(sellerObj.full_name, "مستخدم"),
      governorate: asNullableString(sellerObj.governorate),
      accountStatus: asString(sellerObj.account_status, "active"),
    },
    reportsCount: asNumber(row.reports_count),
  };
}

function parseDetail(payload: unknown): AdminListingDetail | null {
  if (!isRecord(payload)) return null;

  const sellerObj = isRecord(payload.seller) ? payload.seller : null;
  const images: ListingImageItem[] = Array.isArray(payload.images)
    ? payload.images.filter(isRecord).map((img) => {
        const storagePath = asString(img.storage_path);
        return {
          id: asString(img.id),
          storagePath,
          imageUrl: buildListingImageUrl(storagePath),
          position: asNumber(img.position),
          createdAt: asString(img.created_at),
        };
      })
    : [];

  const moderationHistory: ListingModerationEvent[] = Array.isArray(payload.moderation_history)
    ? payload.moderation_history.filter(isRecord).map((ev) => ({
        id: asString(ev.id),
        action: asString(ev.action),
        actorRole: asString(ev.actor_role),
        reason: asNullableString(ev.reason),
        previousStatus: asNullableString(ev.previous_status),
        newStatus: asNullableString(ev.new_status),
        createdAt: asString(ev.created_at),
      }))
    : [];

  return {
    id: asString(payload.id),
    title: asString(payload.title, "إعلان بدون عنوان"),
    description: asString(payload.description),
    categoryId: asString(payload.category_id),
    categoryNameAr: asString(payload.category_name_ar, "غير مصنف"),
    listingMode: asString(payload.listing_mode, "sale"),
    priceEgp: asNullableNumber(payload.price_egp),
    currency: asString(payload.currency, "EGP"),
    exchangePreferences: asNullableString(payload.exchange_preferences),
    itemCondition: asString(payload.item_condition, "good"),
    subject: asNullableString(payload.subject),
    gradeLevel: asNullableString(payload.grade_level),
    governorate: asString(payload.governorate, "غير محدد"),
    city: asNullableString(payload.city),
    status: asListingStatus(payload.status),
    createdAt: asString(payload.created_at),
    updatedAt: asString(payload.updated_at),
    reportsCount: asNumber(payload.reports_count),
    transactionsCount: asNumber(payload.transactions_count),
    seller: sellerObj
      ? {
          id: asString(sellerObj.id),
          fullName: asString(sellerObj.full_name, "مستخدم"),
          governorate: asNullableString(sellerObj.governorate),
          city: asNullableString(sellerObj.city),
          accountStatus: asString(sellerObj.account_status, "active"),
          createdAt: asNullableString(sellerObj.created_at),
        }
      : null,
    images,
    moderationHistory,
  };
}

export async function fetchListingCategoryOptions(): Promise<CategoryFilterOption[]> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("categories")
      .select("id, name_ar")
      .order("sort_order", { ascending: true });

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({ id: row.id, nameAr: row.name_ar }));
  } catch {
    return [];
  }
}

export async function fetchAdminListingsList(
  filters: NormalizedListingListFilters
): Promise<SupabaseResult<PaginatedListingsResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const [rpcRes, categories] = await Promise.all([
      supabase.rpc("admin_list_listings", {
        p_search: filters.search || undefined,
        p_category_id: filters.categoryId || undefined,
        p_status: filters.status === "all" ? undefined : filters.status,
        p_page: filters.page,
        p_page_size: filters.pageSize,
      }),
      fetchListingCategoryOptions(),
    ]);

    if (rpcRes.error) {
      return { ok: false, error: normalizeSupabaseError(rpcRes.error) };
    }

    const payload: unknown = rpcRes.data;
    if (!isRecord(payload)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_LISTINGS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة قائمة الإعلانات من الخادم.",
        },
      };
    }

    const items = Array.isArray(payload.items)
      ? payload.items.filter(isRecord).map(parseListItem)
      : [];

    return {
      ok: true,
      data: {
        items,
        total: asNumber(payload.total),
        page: asNumber(payload.page, filters.page),
        pageSize: asNumber(payload.page_size, filters.pageSize),
        filters,
        categories,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function fetchAdminListingDetail(
  listingId: string
): Promise<SupabaseResult<AdminListingDetail | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_get_listing_detail", {
      p_listing_id: listingId,
    });

    if (error) {
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    if (data === null || data === undefined) {
      return { ok: true, data: null };
    }

    return { ok: true, data: parseDetail(data) };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function moderateListingRecord(
  input: ValidatedModerateListingInput
): Promise<SupabaseResult<ModeratedListingResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_moderate_listing", {
      p_listing_id: input.listingId,
      p_new_status: input.newStatus,
      p_reason: input.reason,
      p_expected_updated_at: input.expectedUpdatedAt ?? undefined,
    });

    if (error) {
      if (error.code === "40001") {
        return {
          ok: false,
          error: {
            category: "conflict",
            code: "40001",
            status: 409,
            messageAr:
              "تم تعديل هذا الإعلان في عملية متزامنة أخرى. يرجى تحديث الصفحة ثم المحاولة مجددًا.",
          },
        };
      }
      return { ok: false, error: normalizeSupabaseError(error) };
    }

    const row = Array.isArray(data) ? data[0] : null;
    if (!row || !isListingStatus(row.status)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_MODERATION_RESPONSE",
          status: null,
          messageAr: "لم تُعد قاعدة البيانات نتيجة صالحة لقرار الإشراف.",
        },
      };
    }

    return {
      ok: true,
      data: {
        listingId: row.listing_id,
        status: row.status,
        updatedAt: row.updated_at,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}
