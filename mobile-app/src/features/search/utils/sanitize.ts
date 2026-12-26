import { MAX_SEARCH_QUERY_LENGTH } from '../constants';
import type { ListingSearchFilters } from '../types';

/**
 * Explicit allowlist of public listing text columns searchable via PostgREST `.or()`.
 */
export const LISTING_SEARCH_COLUMNS = [
  'title',
  'description',
  'subject',
  'grade_level',
] as const;

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F-\u009F]/g;
const POSTGREST_UNSAFE_CHARS_REGEX = /[,():.%_*\\"'`;]/g;
const POSTGREST_STRUCTURAL_CHECK = /[\u0000-\u001F\u007F-\u009F,():.%_*\\"'`;]/;

/**
 * Sanitizes user search text before passing into PostgREST `.ilike()` or `.or()` filters:
 * - Strips invisible ASCII/C1 control characters (\x00-\x1F, \x7F-\x9F)
 * - Strips PostgREST filter delimiters, operators, quotes, and LIKE wildcards (, ( ) : . % _ * \ " ' ` ;)
 * - Preserves natural Arabic letters/diacritics, English letters, Arabic/Latin digits, hyphens (-), plus (+), and spaces
 * - Collapses whitespace and caps length to MAX_SEARCH_QUERY_LENGTH.
 */
export function sanitizeSearchText(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(CONTROL_CHARS_REGEX, ' ')
    .replace(POSTGREST_UNSAFE_CHARS_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

/**
 * Safely constructs a PostgREST `.or()` filter expression across the explicit
 * `LISTING_SEARCH_COLUMNS` allowlist.
 * Defense-in-depth: runs `sanitizeSearchText`, asserts the structural-delimiter invariant,
 * and emits exactly one `col.ilike.%value%` clause per allowlisted column.
 */
export function buildListingsSearchOrFilter(rawQuery: string): string | null {
  const clean = sanitizeSearchText(rawQuery);
  if (clean.length === 0) {
    return null;
  }

  // Secondary invariant check: guarantee no PostgREST syntax character survived
  if (POSTGREST_STRUCTURAL_CHECK.test(clean)) {
    return null;
  }

  const pattern = `%${clean}%`;
  return LISTING_SEARCH_COLUMNS.map(
    (column) => `${column}.ilike.${pattern}`
  ).join(',');
}

export function parseNonNegativePrice(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!normalized) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return Number.NaN;
  }
  return Number(normalized);
}

export function validatePriceRange(
  minPriceText: string,
  maxPriceText: string
): {
  ok: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  errorMessage?: string;
} {
  const minPrice = parseNonNegativePrice(minPriceText);
  const maxPrice = parseNonNegativePrice(maxPriceText);

  if (minPrice !== null && (Number.isNaN(minPrice) || minPrice < 0)) {
    return {
      ok: false,
      minPrice: null,
      maxPrice: null,
      errorMessage: 'الحد الأدنى للسعر يجب أن يكون رقمًا غير سالب.',
    };
  }

  if (maxPrice !== null && (Number.isNaN(maxPrice) || maxPrice < 0)) {
    return {
      ok: false,
      minPrice: null,
      maxPrice: null,
      errorMessage: 'الحد الأقصى للسعر يجب أن يكون رقمًا غير سالب.',
    };
  }

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return {
      ok: false,
      minPrice: null,
      maxPrice: null,
      errorMessage: 'الحد الأدنى للسعر لا يمكن أن يكون أكبر من الحد الأقصى.',
    };
  }

  return { ok: true, minPrice, maxPrice };
}

export function countActiveFilters(filters: ListingSearchFilters): number {
  let count = 0;
  if (filters.categoryId) count += 1;
  if (filters.subject.trim()) count += 1;
  if (filters.gradeLevel.trim()) count += 1;
  if (filters.condition) count += 1;
  if (filters.minPriceText.trim()) count += 1;
  if (filters.maxPriceText.trim()) count += 1;
  if (filters.governorate.trim()) count += 1;
  if (filters.area.trim()) count += 1;
  if (filters.transactionType) count += 1;
  if (filters.sortBy !== 'newest') count += 1;
  return count;
}
