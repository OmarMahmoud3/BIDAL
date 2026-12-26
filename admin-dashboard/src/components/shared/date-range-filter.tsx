"use client";

import { Calendar, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface DateRangeValue {
  from: string;
  to: string;
}

export interface DateRangeFilterProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  showPresets?: boolean;
  className?: string;
}

function formatDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getPresetRange(days: number): DateRangeValue {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - days);
  return { from: formatDateIso(start), to: formatDateIso(end) };
}

export function DateRangeFilter({
  value,
  onChange,
  showPresets = true,
  className,
}: DateRangeFilterProps) {
  const hasValue = Boolean(value.from || value.to);

  return (
    <div
      role="group"
      aria-label="تصفية حسب النطاق الزمني"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
        <span>من</span>
      </div>
      <Input
        type="date"
        dir="ltr"
        value={value.from}
        max={value.to || undefined}
        onChange={(e) => onChange({ ...value, from: e.target.value })}
        aria-label="تاريخ البداية"
        className="w-36 text-xs"
      />

      <span className="text-xs font-medium text-muted-foreground">إلى</span>
      <Input
        type="date"
        dir="ltr"
        value={value.to}
        min={value.from || undefined}
        onChange={(e) => onChange({ ...value, to: e.target.value })}
        aria-label="تاريخ النهاية"
        className="w-36 text-xs"
      />

      {showPresets ? (
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(getPresetRange(7))}
          >
            7 أيام
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(getPresetRange(30))}
          >
            30 يومًا
          </Button>
        </div>
      ) : null}

      {hasValue ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onChange({ from: "", to: "" })}
          aria-label="مسح النطاق الزمني"
          className="h-8 w-8"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
