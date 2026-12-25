import type { ListingSearchFilters, SearchSortOption } from './types';

export const SEARCH_DEBOUNCE_MS = 400;
export const SEARCH_PAGE_SIZE = 10;
export const MAX_SEARCH_QUERY_LENGTH = 100;

export const DEFAULT_SEARCH_FILTERS: ListingSearchFilters = {
  query: '',
  categoryId: null,
  subject: '',
  gradeLevel: '',
  condition: null,
  minPriceText: '',
  maxPriceText: '',
  governorate: '',
  area: '',
  transactionType: null,
  sortBy: 'newest',
};

export const SEARCH_SORT_OPTIONS: {
  value: SearchSortOption;
  labelAr: string;
}[] = [
  { value: 'newest', labelAr: 'الأحدث' },
  { value: 'price_asc', labelAr: 'السعر: الأقل أولًا' },
  { value: 'price_desc', labelAr: 'السعر: الأعلى أولًا' },
];
