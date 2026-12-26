"use client";

import { ArrowUpDown } from "lucide-react";
import * as React from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { EmptyState, ErrorState, TableSkeleton } from "./state-views";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: ReadonlyArray<DataTableColumn<T>>;
  rows: ReadonlyArray<T>;
  getRowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  sortKey?: string;
  sortDirection?: "asc" | "desc";
  onSortChange?: (columnKey: string) => void;
  footer?: React.ReactNode;
  caption?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = "لا توجد بيانات لعرضها",
  emptyDescription = "جرّب تعديل معايير البحث أو الفلاتر الحالية.",
  emptyAction,
  sortKey,
  sortDirection,
  onSortChange,
  footer,
  caption,
  className,
}: DataTableProps<T>) {
  if (loading) {
    return <TableSkeleton columns={columns.length} rows={5} />;
  }

  if (error) {
    return <ErrorState description={error} onRetry={onRetry} />;
  }

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <Card className={cn("overflow-hidden shadow-xs", className)}>
      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-start text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className="border-b border-border bg-surface-subtle/80 text-xs font-semibold text-muted-foreground">
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      isSorted ? (sortDirection === "asc" ? "ascending" : "descending") : undefined
                    }
                    className={cn(
                      "whitespace-nowrap px-4 py-3 text-start font-semibold",
                      col.headerClassName
                    )}
                  >
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.key)}
                        className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
                      >
                        <span>{col.header}</span>
                        <ArrowUpDown
                          className={cn("h-3.5 w-3.5", isSorted ? "text-primary" : "opacity-50")}
                          aria-hidden="true"
                        />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {rows.map((row) => (
              <tr key={getRowKey(row)} className="transition-colors hover:bg-surface-subtle/50">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn("px-4 py-3.5 align-middle text-foreground", col.cellClassName)}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </Card>
  );
}
