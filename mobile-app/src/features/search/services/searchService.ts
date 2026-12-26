import type {
  ItemCondition,
  ListingCardItem,
  ListingStatus,
  TransactionType,
} from '@/features/listings';
import { supabase } from '@/services';
import { clampPagination, isValidUuid } from '@/utils';

import { SEARCH_PAGE_SIZE } from '../constants';
import type { ListingSearchFilters, ListingSearchResult } from '../types';
import {
  buildListingsSearchOrFilter,
  sanitizeSearchText,
  validatePriceRange,
} from '../utils/sanitize';

const LISTING_IMAGES_BUCKET = 'listing-images';

function getCoverUrl(
  images: { storage_path: string; position: number }[] | null
): string | null {
  if (!images || images.length === 0) return null;
  const sorted = [...images].sort((a, b) => a.position - b.position);
  const first = sorted[0]?.storage_path;
  if (!first) return null;
  return supabase.storage.from(LISTING_IMAGES_BUCKET).getPublicUrl(first).data
    .publicUrl;
}

/**
 * Executes real PostgreSQL/Supabase search & filtering with pagination and exact result count.
 * - Enforces `status = 'active'` (alongside RLS).
 * - Sanitizes all text inputs to prevent PostgREST filter injection.
 * - Exposes only public listing fields (zero private seller data).
 */
export async function searchListings(
  filters: ListingSearchFilters,
  page: number,
  pageSize: number = SEARCH_PAGE_SIZE
): Promise<ListingSearchResult> {
  const priceCheck = validatePriceRange(
    filters.minPriceText,
    filters.maxPriceText
  );
  if (!priceCheck.ok) {
    return {
      ok: false,
      items: [],
      totalCount: 0,
      hasMore: false,
      errorMessage: priceCheck.errorMessage,
    };
  }

  if (filters.categoryId && !isValidUuid(filters.categoryId)) {
    return {
      ok: false,
      items: [],
      totalCount: 0,
      hasMore: false,
      errorMessage: 'معرّف التصنيف المختار غير صالح.',
    };
  }

  const { from, to } = clampPagination(page, pageSize, SEARCH_PAGE_SIZE);

  let query = supabase
    .from('listings')
    .select(
      'id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position)',
      { count: 'exact' }
    )
    .eq('status', 'active');

  // General search across allowlisted listing columns via sanitized PostgREST .or() builder
  const safeOrFilter = buildListingsSearchOrFilter(filters.query);
  if (safeOrFilter) {
    query = query.or(safeOrFilter);
  }

  if (filters.categoryId) {
    query = query.eq('category_id', filters.categoryId);
  }

  const cleanSubject = sanitizeSearchText(filters.subject);
  if (cleanSubject.length > 0) {
    query = query.ilike('subject', `%${cleanSubject}%`);
  }

  const cleanGrade = sanitizeSearchText(filters.gradeLevel);
  if (cleanGrade.length > 0) {
    query = query.ilike('grade_level', `%${cleanGrade}%`);
  }

  if (filters.condition) {
    query = query.eq('item_condition', filters.condition);
  }

  if (filters.transactionType) {
    query = query.eq('listing_mode', filters.transactionType);
  }

  if (priceCheck.minPrice !== null) {
    query = query.gte('price_egp', priceCheck.minPrice);
  }

  if (priceCheck.maxPrice !== null) {
    query = query.lte('price_egp', priceCheck.maxPrice);
  }

  const cleanGov = sanitizeSearchText(filters.governorate);
  if (cleanGov.length > 0) {
    query = query.eq('governorate', cleanGov);
  }

  const cleanArea = sanitizeSearchText(filters.area);
  if (cleanArea.length > 0) {
    query = query.ilike('city', `%${cleanArea}%`);
  }

  // Sorting
  if (filters.sortBy === 'price_asc') {
    query = query
      .order('price_egp', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });
  } else if (filters.sortBy === 'price_desc') {
    query = query
      .order('price_egp', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return {
      ok: false,
      items: [],
      totalCount: 0,
      hasMore: false,
      errorMessage: 'تعذر تنفيذ البحث حاليًا. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  const rows = data ?? [];
  const totalCount = typeof count === 'number' ? count : rows.length;
  const items: ListingCardItem[] = rows.map((row) => {
    const catRel = Array.isArray(row.categories)
      ? row.categories[0]
      : row.categories;

    return {
      id: row.id,
      ownerId: row.owner_id,
      title: row.title,
      priceEgp: row.price_egp,
      transactionType: row.listing_mode as TransactionType,
      condition: row.item_condition as ItemCondition,
      status: row.status as ListingStatus,
      governorate: row.governorate,
      area: row.city,
      categoryId: row.category_id,
      categoryNameAr: catRel?.name_ar ?? null,
      coverImageUrl: getCoverUrl(row.listing_images),
      createdAt: row.created_at,
    };
  });

  return {
    ok: true,
    items,
    totalCount,
    hasMore: from + items.length < totalCount,
  };
}
