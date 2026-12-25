import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ListingCardItem } from '@/features/listings';

import {
  DEFAULT_SEARCH_FILTERS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_PAGE_SIZE,
} from '../constants';
import { searchListings } from '../services/searchService';
import type { ListingSearchFilters } from '../types';
import { countActiveFilters, validatePriceRange } from '../utils/sanitize';

export function useListingSearch(initialQuery = '') {
  const [filters, setFilters] = useState<ListingSearchFilters>({
    ...DEFAULT_SEARCH_FILTERS,
    query: initialQuery,
  });
  const [debouncedFilters, setDebouncedFilters] =
    useState<ListingSearchFilters>({
      ...DEFAULT_SEARCH_FILTERS,
      query: initialQuery,
    });

  const [items, setItems] = useState<ListingCardItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  // Debounce text & price inputs (400ms) so typing never fires a request per keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedFilters(filters);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters]);

  const priceValidation = useMemo(
    () => validatePriceRange(filters.minPriceText, filters.maxPriceText),
    [filters.minPriceText, filters.maxPriceText]
  );

  // Execute PostgreSQL search whenever debounced filters change
  useEffect(() => {
    let cancelled = false;
    const seq = ++requestSeqRef.current;

    const run = async () => {
      const res = await searchListings(debouncedFilters, 0, SEARCH_PAGE_SIZE);
      if (cancelled || seq !== requestSeqRef.current) return;

      if (res.ok) {
        setItems(res.items);
        setTotalCount(res.totalCount);
        setHasMore(res.hasMore);
        setPage(0);
        setErrorMessage(null);
      } else {
        setItems([]);
        setTotalCount(0);
        setHasMore(false);
        setErrorMessage(res.errorMessage ?? 'تعذر تنفيذ البحث حاليًا.');
      }

      setIsLoading(false);
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [debouncedFilters]);

  const updateFilter = useCallback(
    <K extends keyof ListingSearchFilters>(
      key: K,
      value: ListingSearchFilters[K]
    ) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_SEARCH_FILTERS);
    setDebouncedFilters(DEFAULT_SEARCH_FILTERS);
  }, []);

  const reload = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await searchListings(debouncedFilters, 0, SEARCH_PAGE_SIZE);
      if (seq !== requestSeqRef.current) return;
      if (res.ok) {
        setItems(res.items);
        setTotalCount(res.totalCount);
        setHasMore(res.hasMore);
        setPage(0);
      } else {
        setErrorMessage(res.errorMessage ?? 'تعذر تنفيذ البحث حاليًا.');
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [debouncedFilters]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    const seq = requestSeqRef.current;
    try {
      const nextPage = page + 1;
      const res = await searchListings(
        debouncedFilters,
        nextPage,
        SEARCH_PAGE_SIZE
      );
      if (seq !== requestSeqRef.current) return;
      if (res.ok) {
        setItems((prev) => {
          const existing = new Set(prev.map((i) => i.id));
          const uniqueNext = res.items.filter((i) => !existing.has(i.id));
          return [...prev, ...uniqueNext];
        });
        setTotalCount(res.totalCount);
        setHasMore(res.hasMore);
        setPage(nextPage);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, page, debouncedFilters]);

  const activeFilterCount = useMemo(
    () => countActiveFilters(filters),
    [filters]
  );

  return {
    filters,
    items,
    totalCount,
    hasMore,
    isLoading,
    isLoadingMore,
    errorMessage,
    priceValidationError: priceValidation.ok
      ? null
      : (priceValidation.errorMessage ?? null),
    activeFilterCount,
    updateFilter,
    resetFilters,
    reload,
    loadMore,
  };
}
