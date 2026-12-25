import type {
  ItemCondition,
  ListingCardItem,
  ListingStatus,
  TransactionType,
} from '@/features/listings';
import { supabase } from '@/services';

import type { FavoriteListingEntry, FavoritesServiceResult } from '../types';

const LISTING_IMAGES_BUCKET = 'listing-images';

function getCoverUrl(
  images: { storage_path: string; position: number }[] | null | undefined
): string | null {
  if (!images || images.length === 0) return null;
  const sorted = [...images].sort((a, b) => a.position - b.position);
  const first = sorted[0]?.storage_path;
  if (!first) return null;
  return supabase.storage.from(LISTING_IMAGES_BUCKET).getPublicUrl(first).data
    .publicUrl;
}

async function getVerifiedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.id) {
    return null;
  }
  return data.user.id;
}

export async function fetchFavoriteIds(): Promise<
  FavoritesServiceResult<string[]>
> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: true, data: [] };
  }

  const { data, error } = await supabase
    .from('favorites')
    .select('listing_id')
    .eq('user_id', userId);

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر مزامنة قائمة المفضلة حاليًا.',
    };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => r.listing_id),
  };
}

/**
 * Fetches the authenticated user's saved listings from Supabase.
 * - RLS enforces `user_id = auth.uid()`.
 * - Safely represents listings that became unavailable/archived (`listings: null` under RLS)
 *   so the user can cleanly remove them from their favorites.
 */
export async function fetchFavoriteListings(): Promise<
  FavoritesServiceResult<FavoriteListingEntry[]>
> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لعرض قائمة المفضلة.',
    };
  }

  const { data, error } = await supabase
    .from('favorites')
    .select(
      'listing_id, created_at, listings(id, owner_id, title, price_egp, listing_mode, item_condition, status, governorate, city, category_id, created_at, categories(id, name_ar), listing_images(storage_path, position))'
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل قائمة المفضلة. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  const entries: FavoriteListingEntry[] = (data ?? []).map((row) => {
    const rawListing = Array.isArray(row.listings)
      ? row.listings[0]
      : row.listings;

    if (!rawListing) {
      return {
        listingId: row.listing_id,
        favoritedAt: row.created_at,
        isAvailable: false,
        listing: null,
      };
    }

    const catRel = Array.isArray(rawListing.categories)
      ? rawListing.categories[0]
      : rawListing.categories;

    const card: ListingCardItem = {
      id: rawListing.id,
      ownerId: rawListing.owner_id,
      title: rawListing.title,
      priceEgp: rawListing.price_egp,
      transactionType: rawListing.listing_mode as TransactionType,
      condition: rawListing.item_condition as ItemCondition,
      status: rawListing.status as ListingStatus,
      governorate: rawListing.governorate,
      area: rawListing.city,
      categoryId: rawListing.category_id,
      categoryNameAr: catRel?.name_ar ?? null,
      coverImageUrl: getCoverUrl(rawListing.listing_images),
      createdAt: rawListing.created_at,
    };

    return {
      listingId: row.listing_id,
      favoritedAt: row.created_at,
      isAvailable: card.status === 'active',
      listing: card,
    };
  });

  return { ok: true, data: entries };
}

export async function addFavorite(
  listingId: string
): Promise<FavoritesServiceResult> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لإضافة الإعلان إلى المفضلة.',
    };
  }

  const { error } = await supabase
    .from('favorites')
    .insert({ user_id: userId, listing_id: listingId });

  if (error) {
    // Primary key unique constraint (23505) means already favorited — treat idempotently
    if (error.code === '23505') {
      return { ok: true };
    }
    return {
      ok: false,
      errorMessage: 'تعذر إضافة الإعلان إلى المفضلة. ربما لم يعد الإعلان متاحًا.',
    };
  }

  return { ok: true };
}

export async function removeFavorite(
  listingId: string
): Promise<FavoritesServiceResult> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لتعديل المفضلة.',
    };
  }

  const { error } = await supabase
    .from('favorites')
    .delete()
    .eq('user_id', userId)
    .eq('listing_id', listingId);

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر إزالة الإعلان من المفضلة. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  return { ok: true };
}
