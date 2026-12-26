"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: ReadonlyArray<number>;
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  className,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  return (
    <nav
      aria-label="التنقل بين الصفحات"
      className={cn(
        "flex flex-col gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <span>
          صفحة <strong className="text-foreground">{currentPage}</strong> من{" "}
          <strong className="text-foreground">{totalPages}</strong> (إجمالي{" "}
          <strong className="text-foreground">{totalItems}</strong> عنصر)
        </span>

        {onPageSizeChange ? (
          <div className="flex items-center gap-1.5">
            <label htmlFor="pagination-page-size" className="sr-only">
              عدد العناصر في الصفحة
            </label>
            <Select
              id="pagination-page-size"
              value={String(pageSize)}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-8 w-20 px-2 py-1 text-xs"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size} / صفحة
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!canPrev}
          onClick={() => onPageChange(1)}
          aria-label="الصفحة الأولى"
          className="h-8 w-8"
        >
          <ChevronsLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!canPrev}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="الصفحة السابقة"
          className="h-8 w-8"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!canNext}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="الصفحة التالية"
          className="h-8 w-8"
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!canNext}
          onClick={() => onPageChange(totalPages)}
          aria-label="الصفحة الأخيرة"
          className="h-8 w-8"
        >
          <ChevronsRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
