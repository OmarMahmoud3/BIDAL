import { normalizeSupabaseError, type SupabaseResult } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { isTransactionStatus, isTransactionType } from "../schemas/transaction-filters.schema";
import type {
  AdminSellerRatingItem,
  AdminTransactionDetail,
  AdminTransactionListItem,
  NormalizedRatingListFilters,
  NormalizedTransactionListFilters,
  PaginatedRatingsResult,
  PaginatedTransactionsResult,
  SellerRatingSummaryItem,
  TransactionStatus,
  TransactionType,
} from "../types/transaction.types";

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

function asStatus(value: unknown): TransactionStatus {
  return isTransactionStatus(value) ? value : "pending_buyer_confirmation";
}

function asType(value: unknown): TransactionType {
  return isTransactionType(value) ? value : "sale";
}

function parseTransactionItem(row: JsonRecord): AdminTransactionListItem {
  return {
    id: asString(row.id),
    status: asStatus(row.status),
    transactionType: asType(row.transaction_type),
    listingId: asString(row.listing_id),
    listingTitle: asNullableString(row.listing_title),
    listingStatus: asNullableString(row.listing_status),
    sellerId: asString(row.seller_id),
    sellerName: asNullableString(row.seller_name),
    buyerId: asString(row.buyer_id),
    buyerName: asNullableString(row.buyer_name),
    hasRating: row.has_rating === true,
    ratingValue: asNullableNumber(row.rating_value),
    sellerConfirmedAt: asString(row.seller_confirmed_at),
    completedAt: asNullableString(row.completed_at),
    cancelledAt: asNullableString(row.cancelled_at),
    createdAt: asString(row.created_at),
  };
}

function parseTransactionDetail(payload: unknown): AdminTransactionDetail | null {
  if (!isRecord(payload)) return null;

  const listingObj = isRecord(payload.listing) ? payload.listing : null;
  const sellerObj = isRecord(payload.seller) ? payload.seller : null;
  const buyerObj = isRecord(payload.buyer) ? payload.buyer : null;
  const ratingObj = isRecord(payload.rating) ? payload.rating : null;

  return {
    id: asString(payload.id),
    status: asStatus(payload.status),
    transactionType: asType(payload.transaction_type),
    conversationId: asString(payload.conversation_id),
    sellerConfirmedAt: asString(payload.seller_confirmed_at),
    buyerConfirmedAt: asNullableString(payload.buyer_confirmed_at),
    completedAt: asNullableString(payload.completed_at),
    cancelledBy: asNullableString(payload.cancelled_by),
    cancelledAt: asNullableString(payload.cancelled_at),
    createdAt: asString(payload.created_at),
    updatedAt: asString(payload.updated_at),
    listing: listingObj
      ? {
          id: asString(listingObj.id),
          title: asString(listingObj.title, "إعلان محذوف أو غير متاح"),
          status: asString(listingObj.status, "archived"),
          listingMode: asString(listingObj.listing_mode, "sale"),
          priceEgp: asNullableNumber(listingObj.price_egp),
          governorate: asString(listingObj.governorate, "غير محدد"),
        }
      : null,
    seller: sellerObj
      ? {
          id: asString(sellerObj.id),
          fullName: asString(sellerObj.full_name, "بائع"),
          governorate: asNullableString(sellerObj.governorate),
          accountStatus: asString(sellerObj.account_status, "active"),
        }
      : null,
    buyer: buyerObj
      ? {
          id: asString(buyerObj.id),
          fullName: asString(buyerObj.full_name, "مشتري"),
          governorate: asNullableString(buyerObj.governorate),
          accountStatus: asString(buyerObj.account_status, "active"),
        }
      : null,
    rating: ratingObj
      ? {
          id: asString(ratingObj.id),
          rating: asNumber(ratingObj.rating),
          comment: asNullableString(ratingObj.comment),
          createdAt: asString(ratingObj.created_at),
          updatedAt: asString(ratingObj.updated_at),
        }
      : null,
  };
}

function parseRatingItem(row: JsonRecord): AdminSellerRatingItem {
  return {
    id: asString(row.id),
    transactionId: asString(row.transaction_id),
    listingId: asString(row.listing_id),
    listingTitle: asNullableString(row.listing_title),
    sellerId: asString(row.seller_id),
    sellerName: asNullableString(row.seller_name),
    raterId: asString(row.rater_id),
    raterName: asNullableString(row.rater_name),
    rating: asNumber(row.rating),
    comment: asNullableString(row.comment),
    createdAt: asString(row.created_at),
  };
}

function parseSummaryItem(row: JsonRecord): SellerRatingSummaryItem {
  return {
    sellerId: asString(row.seller_id),
    sellerName: asString(row.seller_name, "بائع"),
    ratingsCount: asNumber(row.ratings_count),
    averageRating: asNumber(row.average_rating),
  };
}

export async function fetchAdminTransactionsList(
  filters: NormalizedTransactionListFilters
): Promise<SupabaseResult<PaginatedTransactionsResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_list_transactions", {
      p_status: filters.status === "all" ? undefined : filters.status,
      p_type: filters.type === "all" ? undefined : filters.type,
      p_search: filters.search || undefined,
      p_page: filters.page,
      p_page_size: filters.pageSize,
    });

    if (error) return { ok: false, error: normalizeSupabaseError(error) };

    const payload: unknown = data;
    if (!isRecord(payload)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_TRANSACTIONS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة قائمة المعاملات من الخادم.",
        },
      };
    }

    const items = Array.isArray(payload.items)
      ? payload.items.filter(isRecord).map(parseTransactionItem)
      : [];

    return {
      ok: true,
      data: {
        items,
        total: asNumber(payload.total),
        page: asNumber(payload.page, filters.page),
        pageSize: asNumber(payload.page_size, filters.pageSize),
        filters,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function fetchAdminTransactionDetail(
  transactionId: string
): Promise<SupabaseResult<AdminTransactionDetail | null>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_get_transaction_detail", {
      p_transaction_id: transactionId,
    });

    if (error) return { ok: false, error: normalizeSupabaseError(error) };
    if (data === null || data === undefined) return { ok: true, data: null };

    return { ok: true, data: parseTransactionDetail(data) };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}

export async function fetchAdminSellerRatingsList(
  filters: NormalizedRatingListFilters
): Promise<SupabaseResult<PaginatedRatingsResult>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_list_seller_ratings", {
      p_min_rating: filters.minRating ?? undefined,
      p_max_rating: filters.maxRating ?? undefined,
      p_search: filters.search || undefined,
      p_page: filters.page,
      p_page_size: filters.pageSize,
    });

    if (error) return { ok: false, error: normalizeSupabaseError(error) };

    const payload: unknown = data;
    if (!isRecord(payload)) {
      return {
        ok: false,
        error: {
          category: "unknown",
          code: "INVALID_RATINGS_PAYLOAD",
          status: null,
          messageAr: "تعذر قراءة التقييمات من الخادم.",
        },
      };
    }

    const overallObj = isRecord(payload.overall) ? payload.overall : {};
    const items = Array.isArray(payload.items)
      ? payload.items.filter(isRecord).map(parseRatingItem)
      : [];
    const summaries = Array.isArray(payload.summaries)
      ? payload.summaries.filter(isRecord).map(parseSummaryItem)
      : [];

    return {
      ok: true,
      data: {
        overall: {
          totalRatings: asNumber(overallObj.total_ratings),
          averageRating: asNullableNumber(overallObj.average_rating),
          ratedSellersCount: asNumber(overallObj.rated_sellers_count),
        },
        summaries,
        items,
        total: asNumber(payload.total),
        page: asNumber(payload.page, filters.page),
        pageSize: asNumber(payload.page_size, filters.pageSize),
        filters,
      },
    };
  } catch (err) {
    return { ok: false, error: normalizeSupabaseError(err) };
  }
}
