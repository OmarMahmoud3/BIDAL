"use client";

import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import type { NormalizedTransactionListFilters } from "../types/transaction.types";

export function useTransactionsFilters(initial: NormalizedTransactionListFilters) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = React.useState(initial.search);

  const pushParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (!val || val === "all") params.delete(key);
        else params.set(key, val);
      }
      const qs = params.toString();
      router.push(qs ? `/transactions?${qs}` : "/transactions");
    },
    [router, searchParams]
  );

  React.useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === initial.search) return;

    const timer = window.setTimeout(() => {
      pushParams({ q: trimmed || null, page: "1" });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchInput, initial.search, pushParams]);

  const setStatus = (status: string) => pushParams({ status, page: "1" });
  const setType = (type: string) => pushParams({ type, page: "1" });
  const setPage = (page: number) => pushParams({ page: String(page) });
  const setPageSize = (pageSize: number) => pushParams({ pageSize: String(pageSize), page: "1" });

  const resetAll = () => {
    setSearchInput("");
    router.push("/transactions");
  };

  const activeFilterCount =
    (initial.search ? 1 : 0) +
    (initial.status !== "all" ? 1 : 0) +
    (initial.type !== "all" ? 1 : 0);

  return {
    searchInput,
    setSearchInput,
    setStatus,
    setType,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  };
}
