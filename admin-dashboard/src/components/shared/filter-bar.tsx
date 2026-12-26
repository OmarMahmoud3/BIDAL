"use client";

import { Filter, RotateCcw } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterDefinition {
  id: string;
  label: string;
  value: string;
  options: ReadonlyArray<FilterOption>;
  onChange: (value: string) => void;
}

export interface FilterBarProps {
  filters: ReadonlyArray<FilterDefinition>;
  onReset?: () => void;
  activeCount?: number;
  children?: React.ReactNode;
  className?: string;
}

export function FilterBar({
  filters,
  onReset,
  activeCount = 0,
  children,
  className,
}: FilterBarProps) {
  return (
    <div
      role="region"
      aria-label="شريط الفلاتر"
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs lg:flex-row lg:flex-wrap lg:items-center",
        className
      )}
    >
      {children ? <div className="min-w-0 flex-1">{children}</div> : null}

      <div className="flex flex-wrap items-center gap-2">
        {filters.map((filter) => (
          <div key={filter.id} className="min-w-40 flex-1 sm:flex-none">
            <Select
              aria-label={filter.label}
              value={filter.value}
              onChange={(e) => filter.onChange(e.target.value)}
            >
              {filter.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        ))}

        {activeCount > 0 && onReset ? (
          <Button type="button" variant="outline" size="sm" onClick={onReset} className="h-10">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>إعادة تعيين</span>
            <Badge variant="default" className="ms-1 px-1.5 py-0 text-[10px]">
              {activeCount}
            </Badge>
          </Button>
        ) : (
          <span className="hidden items-center gap-1 text-xs text-muted-foreground xl:inline-flex">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>الفلاتر</span>
          </span>
        )}
      </div>
    </div>
  );
}
