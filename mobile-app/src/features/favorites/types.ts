import type { ListingCardItem } from '@/features/listings';

export interface FavoriteListingEntry {
  listingId: string;
  favoritedAt: string;
  isAvailable: boolean;
  listing: ListingCardItem | null;
}

export interface FavoritesServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}

export interface FavoritesContextValue {
  favoriteIds: Set<string>;
  isHydrating: boolean;
  isFavorited: (listingId: string) => boolean;
  isToggling: (listingId: string) => boolean;
  toggleFavorite: (
    listingId: string
  ) => Promise<{ ok: boolean; isFavorited: boolean; errorMessage?: string }>;
  refreshFavorites: () => Promise<void>;
}
