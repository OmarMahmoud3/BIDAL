import { MAX_SEARCH_QUERY_LENGTH } from '../constants';
import type { ListingSearchFilters } from '../types';

/**
 * Sanitizes user search text before passing into PostgREST ilike / or() filters:
 * - Strips PostgREST filter delimiters and wildcard characters (, ( ) % _ * \ " ' ;)
 * - Collapses whitespace and caps length to prevent malformed or abusive queries.
 */
export function sanitizeSearchText(raw: string): string {
  return raw
    .replace(/[,()%_*\\"'`;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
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
