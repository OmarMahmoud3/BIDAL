import type {
  ItemCondition,
  ListingCardItem,
  TransactionType,
} from '@/features/listings';

export type SearchSortOption = 'newest' | 'price_asc' | 'price_desc';

export interface ListingSearchFilters {
  query: string;
  categoryId: string | null;
  subject: string;
  gradeLevel: string;
  condition: ItemCondition | null;
  minPriceText: string;
  maxPriceText: string;
  governorate: string;
  area: string;
  transactionType: TransactionType | null;
  sortBy: SearchSortOption;
}

export interface ListingSearchResult {
  ok: boolean;
  items: ListingCardItem[];
  totalCount: number;
  hasMore: boolean;
  errorMessage?: string;
}
