import { useCallback, useEffect, useState } from 'react';

import {
  fetchLatestListings,
  fetchRecommendedListings,
} from '../services/listingFeedService';
import type { ListingCardItem } from '../types';

const PAGE_SIZE = 10;

export function useHomeListings(options: {
  categoryId: string | null;
  governorate: string | null;
}) {
  const { categoryId, governorate } = options;

  const [latestItems, setLatestItems] = useState<ListingCardItem[]>([]);
  const [recommendedItems, setRecommendedItems] = useState<ListingCardItem[]>(
    []
  );
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      const [latestRes, recRes] = await Promise.all([
        fetchLatestListings({ page: 0, pageSize: PAGE_SIZE, categoryId }),
        fetchRecommendedListings({ governorate, limit: 6 }),
      ]);

      if (cancelled) return;

      if (latestRes.ok) {
        setLatestItems(latestRes.items);
        setHasMore(latestRes.hasMore);
        setPage(0);
        setErrorMessage(null);
      } else {
        setErrorMessage(
          latestRes.errorMessage ?? 'تعذر تحميل الإعلانات حاليًا.'
        );
      }

      if (recRes.ok) {
        setRecommendedItems(recRes.items);
      }

      setIsLoading(false);
    };

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [categoryId, governorate]);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [latestRes, recRes] = await Promise.all([
        fetchLatestListings({ page: 0, pageSize: PAGE_SIZE, categoryId }),
        fetchRecommendedListings({ governorate, limit: 6 }),
      ]);

      if (latestRes.ok) {
        setLatestItems(latestRes.items);
        setHasMore(latestRes.hasMore);
        setPage(0);
      } else {
        setErrorMessage(
          latestRes.errorMessage ?? 'تعذر تحميل الإعلانات حاليًا.'
        );
      }

      if (recRes.ok) {
        setRecommendedItems(recRes.items);
      }
    } finally {
      setIsLoading(false);
    }
  }, [categoryId, governorate]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await fetchLatestListings({
        page: nextPage,
        pageSize: PAGE_SIZE,
        categoryId,
      });
      if (res.ok) {
        setLatestItems((prev) => {
          const existingIds = new Set(prev.map((i) => i.id));
          const uniqueNext = res.items.filter((i) => !existingIds.has(i.id));
          return [...prev, ...uniqueNext];
        });
        setHasMore(res.hasMore);
        setPage(nextPage);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, page, categoryId]);

  return {
    latestItems,
    recommendedItems,
    hasMore,
    isLoading,
    isLoadingMore,
    errorMessage,
    reload,
    loadMore,
  };
}
