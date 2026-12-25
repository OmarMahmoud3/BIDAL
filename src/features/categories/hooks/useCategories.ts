import { useCallback, useEffect, useMemo, useState } from 'react';

import { fetchActiveCategories } from '../services/categoryService';
import type { CategoryRow } from '../types';
import { buildCategoryTree } from '../utils/categoryTree';

export function useCategories() {
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      const res = await fetchActiveCategories();
      if (cancelled) return;

      if (res.ok && res.data) {
        setRows(res.data);
        setErrorMessage(null);
      } else {
        setErrorMessage(
          res.errorMessage ?? 'تعذر تحميل التصنيفات. يرجى المحاولة مرة أخرى.'
        );
      }
      setIsLoading(false);
    };

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, []);

  const loadManual = useCallback(async (mode: 'reload' | 'refresh') => {
    if (mode === 'reload') {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setErrorMessage(null);

    try {
      const res = await fetchActiveCategories();
      if (res.ok && res.data) {
        setRows(res.data);
      } else {
        setErrorMessage(
          res.errorMessage ?? 'تعذر تحميل التصنيفات. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const categories = useMemo(() => buildCategoryTree(rows), [rows]);

  const reload = useCallback(() => loadManual('reload'), [loadManual]);
  const refresh = useCallback(() => loadManual('refresh'), [loadManual]);

  return {
    categories,
    flatCategories: rows,
    isLoading,
    isRefreshing,
    errorMessage,
    reload,
    refresh,
  };
}
