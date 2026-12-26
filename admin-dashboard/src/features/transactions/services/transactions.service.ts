import { AuthorizationError, type AdminActionResult } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

import {
  fetchAdminSellerRatingsList,
  fetchAdminTransactionDetail,
  fetchAdminTransactionsList,
} from "../repositories/transactions.repository";
import {
  isValidTransactionUuid,
  normalizeRatingListFilters,
  normalizeTransactionListFilters,
} from "../schemas/transaction-filters.schema";
import type {
  AdminRatingListFilters,
  AdminTransactionDetail,
  AdminTransactionListFilters,
  PaginatedRatingsResult,
  PaginatedTransactionsResult,
} from "../types/transaction.types";

/**
 * Read-only paginated list of transactions. Requires `transactions.read`.
 */
export async function listAdminTransactions(
  rawFilters: AdminTransactionListFilters = {}
): Promise<AdminActionResult<PaginatedTransactionsResult>> {
  try {
    await requirePermission("transactions.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض المعاملات.",
    };
  }

  const filters = normalizeTransactionListFilters(rawFilters);
  const res = await fetchAdminTransactionsList(filters);

  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Read-only single transaction detail. Requires `transactions.read`.
 */
export async function getAdminTransactionDetail(
  transactionId: string
): Promise<AdminActionResult<AdminTransactionDetail | null>> {
  try {
    await requirePermission("transactions.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض تفاصيل المعاملة.",
    };
  }

  if (!isValidTransactionUuid(transactionId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "معرّف المعاملة غير صالح.",
    };
  }

  const res = await fetchAdminTransactionDetail(transactionId.trim());
  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}

/**
 * Read-only seller ratings and summaries. Requires `ratings.read`.
 * Never deletes or rewrites ratings.
 */
export async function listAdminSellerRatings(
  rawFilters: AdminRatingListFilters = {}
): Promise<AdminActionResult<PaginatedRatingsResult>> {
  try {
    await requirePermission("ratings.read");
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, code: err.code, message: err.message };
    }
    return {
      ok: false,
      code: "FORBIDDEN_MISSING_PERMISSION",
      message: "لا تملك صلاحية عرض تقييمات البائعين.",
    };
  }

  const filters = normalizeRatingListFilters(rawFilters);
  const res = await fetchAdminSellerRatingsList(filters);

  if (!res.ok) {
    return { ok: false, code: "OPERATION_FAILED", message: res.error.messageAr };
  }

  return { ok: true, data: res.data };
}
