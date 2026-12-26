const CANONICAL_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PAGINATION_LIMITS = {
  minPage: 0,
  minPageSize: 1,
  maxPageSize: 50,
} as const;

/**
 * Validates a canonical UUID string (36 chars, hex + hyphens, no whitespace or injection suffixes).
 */
export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && CANONICAL_UUID_REGEX.test(value);
}

export interface SafePaginationRange {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  toLookahead: number;
}

/**
 * Clamps pagination arguments safely:
 * - `page`: finite integer >= 0 (invalid / negative / NaN / Infinity -> 0)
 * - `pageSize`: finite integer in [1, 50] (invalid -> clamped defaultPageSize)
 * Returns both exact inclusive `to` (`from + pageSize - 1`) and `toLookahead` (`from + pageSize`).
 */
export function clampPagination(
  page: unknown,
  pageSize: unknown,
  defaultPageSize = 10
): SafePaginationRange {
  const safeDefault =
    typeof defaultPageSize === 'number' && Number.isFinite(defaultPageSize)
      ? Math.min(
          PAGINATION_LIMITS.maxPageSize,
          Math.max(PAGINATION_LIMITS.minPageSize, Math.floor(defaultPageSize))
        )
      : 10;

  const safePage =
    typeof page === 'number' && Number.isFinite(page)
      ? Math.max(PAGINATION_LIMITS.minPage, Math.floor(page))
      : PAGINATION_LIMITS.minPage;

  const safePageSize =
    typeof pageSize === 'number' && Number.isFinite(pageSize)
      ? Math.min(
          PAGINATION_LIMITS.maxPageSize,
          Math.max(PAGINATION_LIMITS.minPageSize, Math.floor(pageSize))
        )
      : safeDefault;

  const from = safePage * safePageSize;
  const to = from + safePageSize - 1;
  const toLookahead = from + safePageSize;

  return {
    page: safePage,
    pageSize: safePageSize,
    from,
    to,
    toLookahead,
  };
}

/**
 * Clamps a standalone query `limit` parameter to [1, maxLimit].
 */
export function clampLimit(
  limit: unknown,
  defaultLimit = 6,
  maxLimit: number = PAGINATION_LIMITS.maxPageSize
): number {
  const safeMax = Math.max(1, Math.floor(maxLimit));
  const safeDefault = Math.min(safeMax, Math.max(1, Math.floor(defaultLimit)));
  if (typeof limit !== 'number' || !Number.isFinite(limit)) {
    return safeDefault;
  }
  return Math.min(safeMax, Math.max(1, Math.floor(limit)));
}
