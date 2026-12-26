"use client";

import { Download, RotateCcw } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { DateRangeFilter, type DateRangeValue } from "@/components/shared";
import { Button } from "@/components/ui/button";

import type { AdvancedAnalyticsView } from "../types/analytics.types";
import { type AnalyticsExportReportKey, buildAnalyticsExportCsv } from "../utils/csv-export";

export interface AnalyticsToolbarProps {
  data: AdvancedAnalyticsView;
}

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function AnalyticsToolbar({ data }: AnalyticsToolbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentValue: DateRangeValue = {
    from: data.appliedRange.fromDate,
    to: data.appliedRange.toDate,
  };

  function applyRange(next: DateRangeValue) {
    const params = new URLSearchParams(searchParams.toString());
    if (next.from) params.set("from", next.from);
    else params.delete("from");
    if (next.to) params.set("to", next.to);
    else params.delete("to");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  function applyPresetDays(days: number) {
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    applyRange({ from: formatUtcDate(start), to: formatUtcDate(end) });
  }

  function handleExport(reportKey: AnalyticsExportReportKey) {
    const { filename, csv } = buildAnalyticsExportCsv(data, reportKey);
    triggerCsvDownload(filename, csv);
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-wrap items-end gap-3">
        <DateRangeFilter value={currentValue} onChange={applyRange} />

        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => applyPresetDays(7)}>
            7 أيام
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyPresetDays(30)}>
            30 يومًا
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyPresetDays(90)}>
            90 يومًا
          </Button>
          {data.appliedRange.isFiltered ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => applyRange({ from: "", to: "" })}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إعادة تعيين</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => handleExport("summary")}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>تصدير الملخص CSV</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleExport("daily_trends")}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>تصدير السلاسل اليومية CSV</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleExport("categories_and_modes")}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>تصدير التوزيعات CSV</span>
        </Button>
      </div>
    </div>
  );
}
