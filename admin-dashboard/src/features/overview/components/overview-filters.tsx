"use client";

import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { DateRangeFilter, type DateRangeValue } from "@/components/shared";

interface OverviewFiltersProps {
  initialFrom: string;
  initialTo: string;
}

export function OverviewFilters({ initialFrom, initialTo }: OverviewFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [range, setRange] = React.useState<DateRangeValue>({
    from: initialFrom,
    to: initialTo,
  });

  const handleChange = (next: DateRangeValue) => {
    setRange(next);
    const params = new URLSearchParams(searchParams.toString());

    if (next.from) params.set("from", next.from);
    else params.delete("from");

    if (next.to) params.set("to", next.to);
    else params.delete("to");

    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs">
      <div className="space-y-0.5">
        <p className="text-sm font-semibold text-foreground">النطاق الزمني للتحليلات</p>
        <p className="text-xs text-muted-foreground">
          تُحسب المؤشرات والرسوم البيانية مباشرة على الخادم (الافتراضي آخر 30 يومًا، بحد أقصى 365
          يومًا).
        </p>
      </div>
      <DateRangeFilter value={range} onChange={handleChange} />
    </div>
  );
}
