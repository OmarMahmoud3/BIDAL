import {
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  type AdminRatingListFilters,
  type AdminTransactionListFilters,
  type NormalizedRatingListFilters,
  type NormalizedTransactionListFilters,
  type TransactionStatus,
  type TransactionType,
} from "../types/transaction.types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_SET = new Set<string>(TRANSACTION_STATUSES);
const TYPE_SET = new Set<string>(TRANSACTION_TYPES);

export function isValidTransactionUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function isTransactionStatus(value: unknown): value is TransactionStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function isTransactionType(value: unknown): value is TransactionType {
  return typeof value === "string" && TYPE_SET.has(value);
}

export function normalizeTransactionListFilters(
  input: AdminTransactionListFilters = {}
): NormalizedTransactionListFilters {
  const rawStatus = typeof input.status === "string" ? input.status.trim() : "all";
  const status: TransactionStatus | "all" = isTransactionStatus(rawStatus) ? rawStatus : "all";

  const rawType = typeof input.type === "string" ? input.type.trim() : "all";
  const type: TransactionType | "all" = isTransactionType(rawType) ? rawType : "all";

  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";

  const parsedPage = Number.isFinite(input.page) ? Math.floor(Number(input.page)) : 1;
  const page = Math.max(1, parsedPage);

  const parsedSize = Number.isFinite(input.pageSize) ? Math.floor(Number(input.pageSize)) : 20;
  const pageSize = Math.min(50, Math.max(1, parsedSize));

  return { status, type, search, page, pageSize };
}

function clampStar(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const n = Math.floor(value);
  if (n < 1 || n > 5) return null;
  return n;
}

export function normalizeRatingListFilters(
  input: AdminRatingListFilters = {}
): NormalizedRatingListFilters {
  let minRating = clampStar(input.minRating);
  const maxRating = clampStar(input.maxRating);

  if (minRating !== null && maxRating !== null && minRating > maxRating) {
    minRating = maxRating;
  }

  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";
  const parsedPage = Number.isFinite(input.page) ? Math.floor(Number(input.page)) : 1;
  const page = Math.max(1, parsedPage);

  const parsedSize = Number.isFinite(input.pageSize) ? Math.floor(Number(input.pageSize)) : 20;
  const pageSize = Math.min(50, Math.max(1, parsedSize));

  return { minRating, maxRating, search, page, pageSize };
}
