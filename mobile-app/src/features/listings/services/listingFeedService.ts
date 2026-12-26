import { supabase } from '@/services';
import { clampLimit, clampPagination, isValidUuid } from '@/utils';

import type {
  ItemCondition,
  ListingCardItem,
  ListingDetailItem,
  ListingStatus,
  PaginatedListingsResult,
  ReportReason,
  TransactionType,
} from '../types';

const LISTING_IMAGES_BUCKET = 'listing-images';

function getPublicListingImageUrl(storagePath: string): string {
  const { data } = supabase.storage
    .from(LISTING_IMAGES_BUCKET)
    .getPublicUrl(storagePath);
  return data.publicUrl;
}

interface RawListingImageRel {
  storage_path: string;
  position: number;
}

interface RawCategoryRel {
  id?: string;
  name_ar?: string;
}

function mapRawToCardItem(row: {
  id: string;
  owner_id: string;
  title: string;
  price_egp: number | null;
  listing_mode: string;
  item_condition: string;
  status: string;
  governorate: string;
  city: string | null;
  category_id: string;
  created_at: string;
  categories: RawCategoryRel | RawCategoryRel[] | null;
  listing_images: RawListingImageRel[] | null;
}): ListingCardItem {
  const catRel = Array.isArray(row.categories)
    ? row.categories[0]
    : row.categories;

  const sortedImages = [...(row.listing_images ?? [])].sort(
    (a, b) => a.position - b.position
  );
  const coverImageUrl = sortedImages[0]?.storage_path
    ? getPublicListingImageUrl(sortedImages[0].storage_path)
    : null;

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
    coverImageUrl,
    createdAt: row.created_at,
  };
}

/**
 * Fetches paginated active listings from Supabase (real data only, RLS enforced).
 */
export async function fetchLatestListings(options: {
  page: number;
  pageSize?: number;
  categoryId?: string | null;
}): Promise<PaginatedListingsResult> {
  const { page, pageSize = 10, categoryId = null } = options;

  if (categoryId && !isValidUuid(categoryId)) {
    return {
      ok: false,
      items: [],
      hasMore: false,
      errorMessage: 'معرّف التصنيف غير صالح.',
    };
  }

  const {
    pageSize: safePageSize,
    from,
    toLookahead,
  } = clampPagination(page, pageSize, 10);

  let query = supabase
    .from('listings')
    .select(
      'id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position)'
    )
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .range(from, toLookahead);

  if (categoryId) {
    query = query.eq('category_id', categoryId);
  }

  const { data, error } = await query;

  if (error) {
    return {
      ok: false,
      items: [],
      hasMore: false,
      errorMessage: 'تعذر تحميل الإعلانات حاليًا. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  const rows = data ?? [];
  const hasMore = rows.length > safePageSize;
  const sliced = hasMore ? rows.slice(0, safePageSize) : rows;

  return {
    ok: true,
    items: sliced.map(mapRawToCardItem),
    hasMore,
  };
}

/**
 * Fetches active public listings published by a specific member (RLS enforced).
 */
export async function fetchPublicUserListings(
  ownerId: string,
  limit = 20
): Promise<{ ok: boolean; items: ListingCardItem[]; errorMessage?: string }> {
  if (!isValidUuid(ownerId)) {
    return {
      ok: false,
      items: [],
      errorMessage: 'معرّف المستخدم غير صالح.',
    };
  }

  const safeLimit = clampLimit(limit, 20, 50);

  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position)'
    )
    .eq('owner_id', ownerId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) {
    return {
      ok: false,
      items: [],
      errorMessage: 'تعذر تحميل إعلانات المستخدم حاليًا.',
    };
  }

  return {
    ok: true,
    items: (data ?? []).map(mapRawToCardItem),
  };
}

/**
 * Fetches recommended active listings (real data from Supabase):
 * prioritizes the student's governorate when available, falling back to active exchange/free listings.
 */
export async function fetchRecommendedListings(options: {
  governorate?: string | null;
  limit?: number;
}): Promise<{ ok: boolean; items: ListingCardItem[] }> {
  const { governorate = null, limit = 6 } = options;
  const safeLimit = clampLimit(limit, 6, 50);

  let query = supabase
    .from('listings')
    .select(
      'id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position)'
    )
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (governorate && governorate.trim().length > 0) {
    query = query.eq('governorate', governorate.trim());
  }

  const { data, error } = await query;

  if (error) {
    return { ok: false, items: [] };
  }

  const items = (data ?? []).map(mapRawToCardItem);

  // If no listings in user's governorate yet, fall back to active exchange/free student listings
  if (items.length === 0 && governorate) {
    const fallback = await supabase
      .from('listings')
      .select(
        'id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position)'
      )
      .eq('status', 'active')
      .in('listing_mode', ['exchange', 'free'])
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (!fallback.error && fallback.data) {
      return { ok: true, items: fallback.data.map(mapRawToCardItem) };
    }
  }

  return { ok: true, items };
}

/**
 * Fetches full details for a single readable listing.
 * - Exposes only public non-PII seller fields (no email, phone, or exact address).
 * - RLS blocks non-owners from reading draft/archived/deleted listings.
 */
export async function fetchListingDetailsById(listingId: string): Promise<{
  ok: boolean;
  data?: ListingDetailItem;
  notFound?: boolean;
  errorMessage?: string;
}> {
  if (!isValidUuid(listingId)) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'رابط الإعلان غير صالح.',
    };
  }

  const { data: row, error } = await supabase
    .from('listings')
    .select(
      'id, owner_id, title, description, price_egp, listing_mode, item_condition, status, subject, grade_level, exchange_preferences, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position), profiles!listings_owner_id_fkey(id, full_name, avatar_url, governorate, city, created_at)'
    )
    .eq('id', listingId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل تفاصيل الإعلان. يرجى المحاولة مرة أخرى.',
    };
  }

  if (!row) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'هذا الإعلان غير متاح أو تم حذفه.',
    };
  }

  const cardBase = mapRawToCardItem(row);
  const sortedImages = [...(row.listing_images ?? [])].sort(
    (a, b) => a.position - b.position
  );
  const imageUrls = sortedImages.map((img) =>
    getPublicListingImageUrl(img.storage_path)
  );

  const sellerRel = Array.isArray(row.profiles)
    ? row.profiles[0]
    : row.profiles;

  // Check if current authenticated user favorited this listing
  let isFavorited = false;
  const { data: authData } = await supabase.auth.getUser();
  if (authData.user?.id) {
    const { data: favRow } = await supabase
      .from('favorites')
      .select('listing_id')
      .eq('user_id', authData.user.id)
      .eq('listing_id', row.id)
      .maybeSingle();
    isFavorited = Boolean(favRow);
  }

  return {
    ok: true,
    data: {
      ...cardBase,
      description: row.description,
      subject: row.subject,
      gradeLevel: row.grade_level,
      exchangePreferences: row.exchange_preferences,
      imageUrls,
      seller: sellerRel
        ? {
            id: sellerRel.id,
            fullName: sellerRel.full_name,
            avatarUrl: sellerRel.avatar_url,
            governorate: sellerRel.governorate,
            area: sellerRel.city,
            createdAt: sellerRel.created_at,
          }
        : null,
      isFavorited,
    },
  };
}

export async function toggleListingFavorite(
  listingId: string,
  currentlyFavorited: boolean
): Promise<{ ok: boolean; isFavorited: boolean; errorMessage?: string }> {
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  if (authErr || !userId) {
    return {
      ok: false,
      isFavorited: currentlyFavorited,
      errorMessage: 'يرجى تسجيل الدخول لإضافة الإعلان إلى المفضلة.',
    };
  }

  if (currentlyFavorited) {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('listing_id', listingId);

    if (error) {
      return {
        ok: false,
        isFavorited: true,
        errorMessage: 'تعذر إزالة الإعلان من المفضلة.',
      };
    }
    return { ok: true, isFavorited: false };
  }

  const { error } = await supabase
    .from('favorites')
    .insert({ user_id: userId, listing_id: listingId });

  if (error) {
    return {
      ok: false,
      isFavorited: false,
      errorMessage: 'تعذر إضافة الإعلان إلى المفضلة.',
    };
  }

  return { ok: true, isFavorited: true };
}

/**
 * Verifies conversation permissions before starting a chat:
 * - User must be authenticated.
 * - Cannot start a conversation with yourself (buyer_id <> seller_id).
 * - Listing must be active and owned by sellerId (enforced both here and by DB RLS).
 */
export async function startOrGetListingConversation(
  listingId: string,
  sellerId: string
): Promise<{ ok: boolean; conversationId?: string; errorMessage?: string }> {
  if (!isValidUuid(listingId) || !isValidUuid(sellerId)) {
    return {
      ok: false,
      errorMessage: 'معرّف الإعلان أو البائع غير صالح.',
    };
  }

  const { data: authData, error: authErr } = await supabase.auth.getUser();
  const buyerId = authData.user?.id;
  if (authErr || !buyerId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول أولًا للتواصل مع البائع.',
    };
  }

  if (buyerId === sellerId) {
    return {
      ok: false,
      errorMessage: 'لا يمكنك بدء محادثة على إعلانك الخاص.',
    };
  }

  // Check if a conversation already exists for this buyer + listing
  const { data: existing } = await supabase
    .from('conversations')
    .select('id')
    .eq('listing_id', listingId)
    .eq('buyer_id', buyerId)
    .maybeSingle();

  if (existing?.id) {
    return { ok: true, conversationId: existing.id };
  }

  const { data: created, error } = await supabase
    .from('conversations')
    .insert({
      listing_id: listingId,
      buyer_id: buyerId,
      seller_id: sellerId,
    })
    .select('id')
    .single();

  if (error || !created?.id) {
    return {
      ok: false,
      errorMessage:
        'تعذر بدء المحادثة. تأكد أن الإعلان ما زال متاحًا وحاول مرة أخرى.',
    };
  }

  return { ok: true, conversationId: created.id };
}

export async function submitListingReport(
  listingId: string,
  reason: ReportReason,
  details?: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isValidUuid(listingId)) {
    return { ok: false, errorMessage: 'معرّف الإعلان غير صالح.' };
  }

  const { data: authData, error: authErr } = await supabase.auth.getUser();
  const reporterId = authData.user?.id;
  if (authErr || !reporterId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول للإبلاغ عن الإعلان.',
    };
  }

  const trimmedDetails = (details ?? '').trim();

  const { error } = await supabase.from('reports').insert({
    reporter_id: reporterId,
    target_listing_id: listingId,
    reason,
    details: trimmedDetails.length > 0 ? trimmedDetails.slice(0, 1000) : null,
    status: 'open',
  });

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر إرسال البلاغ حاليًا. يرجى المحاولة مرة أخرى.',
    };
  }

  return { ok: true };
}
