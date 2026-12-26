import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type AdminStatusKey =
  | "active"
  | "pending"
  | "paused"
  | "rejected"
  | "resolved"
  | "suspended"
  | "archived"
  | "open"
  | "in_review"
  | "dismissed";

interface StatusConfig {
  labelAr: string;
  labelEn: string;
  variant: NonNullable<BadgeProps["variant"]>;
  dotClass: string;
}

const STATUS_CONFIG: Record<AdminStatusKey, StatusConfig> = {
  active: {
    labelAr: "نشط",
    labelEn: "Active",
    variant: "success",
    dotClass: "bg-success",
  },
  resolved: {
    labelAr: "تم الحل",
    labelEn: "Resolved",
    variant: "success",
    dotClass: "bg-success",
  },
  pending: {
    labelAr: "قيد الانتظار",
    labelEn: "Pending",
    variant: "warning",
    dotClass: "bg-warning",
  },
  in_review: {
    labelAr: "قيد المراجعة",
    labelEn: "In Review",
    variant: "warning",
    dotClass: "bg-warning",
  },
  open: {
    labelAr: "مفتوح",
    labelEn: "Open",
    variant: "default",
    dotClass: "bg-primary",
  },
  paused: {
    labelAr: "متوقف مؤقتًا",
    labelEn: "Paused",
    variant: "neutral",
    dotClass: "bg-muted-foreground",
  },
  archived: {
    labelAr: "مؤرشف",
    labelEn: "Archived",
    variant: "neutral",
    dotClass: "bg-muted-foreground",
  },
  dismissed: {
    labelAr: "مغلق",
    labelEn: "Dismissed",
    variant: "neutral",
    dotClass: "bg-muted-foreground",
  },
  rejected: {
    labelAr: "مرفوض",
    labelEn: "Rejected",
    variant: "destructive",
    dotClass: "bg-destructive",
  },
  suspended: {
    labelAr: "موقوف",
    labelEn: "Suspended",
    variant: "destructive",
    dotClass: "bg-destructive",
  },
};

export interface StatusBadgeProps {
  status: AdminStatusKey;
  label?: string;
  locale?: "ar" | "en";
  className?: string;
}

export function StatusBadge({ status, label, locale = "ar", className }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const text = label ?? (locale === "en" ? cfg.labelEn : cfg.labelAr);

  return (
    <Badge variant={cfg.variant} className={cn("gap-1.5", className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dotClass)} aria-hidden="true" />
      <span>{text}</span>
    </Badge>
  );
}
