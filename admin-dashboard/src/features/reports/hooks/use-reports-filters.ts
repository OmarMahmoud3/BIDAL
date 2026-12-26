"use client";

import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import type { NormalizedReportListFilters } from "../types/report.types";

export function useReportsFilters(initial: NormalizedReportListFilters) {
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
      router.push(qs ? `/reports?${qs}` : "/reports");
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
  const setReason = (reason: string) => pushParams({ reason, page: "1" });
  const setPriority = (priority: string) => pushParams({ priority, page: "1" });
  const setPage = (page: number) => pushParams({ page: String(page) });
  const setPageSize = (pageSize: number) => pushParams({ pageSize: String(pageSize), page: "1" });

  const resetAll = () => {
    setSearchInput("");
    router.push("/reports");
  };

  const activeFilterCount =
    (initial.search ? 1 : 0) +
    (initial.status !== "all" ? 1 : 0) +
    (initial.reason !== "all" ? 1 : 0) +
    (initial.priority !== "all" ? 1 : 0);

  return {
    searchInput,
    setSearchInput,
    setStatus,
    setReason,
    setPriority,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  };
}
