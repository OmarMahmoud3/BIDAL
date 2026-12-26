"use client";

import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import type { NormalizedListingListFilters } from "../types/listing.types";

export function useListingsFilters(initial: NormalizedListingListFilters) {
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
      router.push(qs ? `/listings?${qs}` : "/listings");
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

  const setCategory = (categoryId: string) => pushParams({ category: categoryId, page: "1" });
  const setStatus = (status: string) => pushParams({ status, page: "1" });
  const setPage = (page: number) => pushParams({ page: String(page) });
  const setPageSize = (pageSize: number) => pushParams({ pageSize: String(pageSize), page: "1" });

  const resetAll = () => {
    setSearchInput("");
    router.push("/listings");
  };

  const activeFilterCount =
    (initial.search ? 1 : 0) + (initial.categoryId ? 1 : 0) + (initial.status !== "all" ? 1 : 0);

  return {
    searchInput,
    setSearchInput,
    setCategory,
    setStatus,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  };
}
