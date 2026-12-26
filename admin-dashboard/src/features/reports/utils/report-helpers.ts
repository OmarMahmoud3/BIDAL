import type { AdminStatusKey } from "@/components/shared";
import type { BadgeProps } from "@/components/ui/badge";

import type {
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from "../types/report.types";

const REPORT_STATUS_META: Record<ReportStatus, { labelAr: string; badgeKey: AdminStatusKey }> = {
  open: { labelAr: "مفتوح", badgeKey: "open" },
  reviewing: { labelAr: "قيد المراجعة", badgeKey: "in_review" },
  resolved: { labelAr: "تم الحل", badgeKey: "resolved" },
  dismissed: { labelAr: "مغلق (مرفوض)", badgeKey: "dismissed" },
};

const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: "محتوى مزعج / سبام",
  inappropriate: "محتوى غير لائق",
  scam: "احتيال أو نصب",
  wrong_category: "تصنيف خاطئ",
  already_sold: "تم البيع مسبقًا",
  other: "سبب آخر",
};

const REPORT_PRIORITY_META: Record<
  ReportPriority,
  { labelAr: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  low: { labelAr: "منخفضة", variant: "neutral" },
  normal: { labelAr: "عادية", variant: "default" },
  high: { labelAr: "مرتفعة", variant: "warning" },
  urgent: { labelAr: "عاجلة", variant: "destructive" },
};

const REPORT_TARGET_LABELS: Record<ReportTargetType, string> = {
  listing: "إعلان",
  user: "مستخدم",
  conversation: "محادثة (بيانات وصفية فقط)",
};

const REPORT_ACTION_LABELS: Record<string, string> = {
  "report.review": "بدء مراجعة البلاغ",
  "report.resolve": "حل البلاغ",
  "report.dismiss": "إغلاق البلاغ دون إجراء",
};

export function getReportStatusMeta(status: ReportStatus) {
  return REPORT_STATUS_META[status];
}

export function getReportReasonLabelAr(reason: ReportReason): string {
  return REPORT_REASON_LABELS[reason];
}

export function getReportPriorityMeta(priority: ReportPriority) {
  return REPORT_PRIORITY_META[priority];
}

export function getReportTargetTypeLabelAr(targetType: ReportTargetType): string {
  return REPORT_TARGET_LABELS[targetType];
}

export function getReportActionLabelAr(action: string): string {
  return REPORT_ACTION_LABELS[action] ?? action;
}
