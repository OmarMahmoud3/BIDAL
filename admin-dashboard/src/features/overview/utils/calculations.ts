import type {
  CategoryListingMetric,
  NormalizedDateRange,
  OverviewAnalyticsData,
  OverviewDateFilterInput,
  OverviewRawAnalytics,
  RecentAdminActivityItem,
  StatusDistributionMetric,
  UsersOverTimePoint,
} from "../types/overview.types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 365;

const LISTING_STATUS_LABELS: Record<string, string> = {
  draft: "مسودة",
  active: "نشط",
  paused: "متوقف مؤقتًا",
  reserved: "محجوز",
  sold: "تم البيع",
  completed: "مكتمل",
  archived: "مؤرشف",
  rejected: "مرفوض",
};

const TRANSACTION_STATUS_LABELS: Record<string, string> = {
  pending_buyer_confirmation: "بانتظار تأكيد المشتري",
  completed: "مكتملة",
  cancelled: "ملغاة",
};

const ADMIN_ACTION_LABELS: Record<string, string> = {
  "admin.bootstrap": "تهيئة أول مدير عام",
  "admin.grant": "منح صلاحية مشرف",
  "admin.role_change": "تعديل دور مشرف",
  "admin.activate": "إعادة تفعيل مشرف",
  "admin.deactivate": "تعطيل مشرف",
  "admin.break_glass_recovery": "استعادة طوارئ",
  "user.suspend": "إيقاف حساب مستخدم",
  "user.unsuspend": "إعادة تفعيل مستخدم",
  "listing.reject": "رفض إعلان",
  "listing.archive": "أرشفة إعلان",
  "report.resolve": "حل بلاغ",
  "report.dismiss": "إغلاق بلاغ",
  "notification.admin_notice": "إرسال إشعار إداري",
};

function parseValidDateOnly(value: string | null | undefined): Date | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Guard against calendar rollovers like 2026-02-31
  if (date.toISOString().slice(0, 10) !== trimmed) return null;
  return date;
}

/**
 * Validates and clamps optional YYYY-MM-DD filters to a safe UTC range (max 365 days).
 */
export function normalizeOverviewDateRange(input: OverviewDateFilterInput): NormalizedDateRange {
  let fromDateObj = parseValidDateOnly(input.from);
  let toDateObj = parseValidDateOnly(input.to);

  if (fromDateObj && toDateObj && fromDateObj.getTime() > toDateObj.getTime()) {
    const tmp = fromDateObj;
    fromDateObj = toDateObj;
    toDateObj = tmp;
  }

  if (fromDateObj && toDateObj) {
    const diffDays = Math.floor(
      (toDateObj.getTime() - fromDateObj.getTime()) / (24 * 60 * 60 * 1000)
    );
    if (diffDays > MAX_RANGE_DAYS) {
      fromDateObj = new Date(toDateObj.getTime() - MAX_RANGE_DAYS * 24 * 60 * 60 * 1000);
    }
  }

  const fromDate = fromDateObj ? fromDateObj.toISOString().slice(0, 10) : "";
  const toDate = toDateObj ? toDateObj.toISOString().slice(0, 10) : "";

  return {
    fromIso: fromDateObj ? `${fromDate}T00:00:00.000Z` : null,
    toIso: toDateObj ? `${toDate}T23:59:59.999Z` : null,
    fromDate,
    toDate,
    isFiltered: Boolean(fromDateObj || toDateObj),
  };
}

export function calculateSharePercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function formatShortArabicDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function getListingStatusLabelAr(status: string): string {
  return LISTING_STATUS_LABELS[status] ?? status;
}

export function getTransactionStatusLabelAr(status: string): string {
  return TRANSACTION_STATUS_LABELS[status] ?? status;
}

export function getAdminActionLabelAr(action: string): string {
  return ADMIN_ACTION_LABELS[action] ?? action;
}

export function computeOverviewAnalytics(
  raw: OverviewRawAnalytics,
  appliedRange: NormalizedDateRange
): OverviewAnalyticsData {
  const categoryTotal = raw.listingsByCategory.reduce((sum, item) => sum + item.count, 0);
  const listingStatusTotal = raw.listingsByStatus.reduce((sum, item) => sum + item.count, 0);
  const transactionStatusTotal = raw.transactionsByStatus.reduce(
    (sum, item) => sum + item.count,
    0
  );

  const usersOverTime: UsersOverTimePoint[] = raw.usersOverTime.map((pt) => ({
    date: pt.date,
    label: formatShortArabicDate(pt.date),
    count: pt.count,
  }));

  const listingsByCategory: CategoryListingMetric[] = raw.listingsByCategory.map((item) => ({
    categoryId: item.categoryId,
    nameAr: item.nameAr,
    count: item.count,
    sharePercent: calculateSharePercent(item.count, categoryTotal),
  }));

  const listingsByStatus: StatusDistributionMetric[] = raw.listingsByStatus.map((item) => ({
    status: item.status,
    labelAr: getListingStatusLabelAr(item.status),
    count: item.count,
    sharePercent: calculateSharePercent(item.count, listingStatusTotal),
  }));

  const transactionsByStatus: StatusDistributionMetric[] = raw.transactionsByStatus.map((item) => ({
    status: item.status,
    labelAr: getTransactionStatusLabelAr(item.status),
    count: item.count,
    sharePercent: calculateSharePercent(item.count, transactionStatusTotal),
  }));

  const recentAdminActivity: RecentAdminActivityItem[] = raw.recentAdminActivity.map((item) => ({
    id: item.id,
    action: item.action,
    actionLabelAr: getAdminActionLabelAr(item.action),
    entityType: item.entityType,
    actorRole: item.actorRole,
    reason: item.reason,
    createdAt: item.createdAt,
  }));

  return {
    appliedRange,
    canReadAudit: raw.canReadAudit,
    totals: raw.totals,
    activeListingRatePercent: calculateSharePercent(
      raw.totals.activeListings,
      raw.totals.totalListings
    ),
    transactionCompletionRatePercent: calculateSharePercent(
      raw.totals.completedTransactions,
      raw.totals.totalTransactions
    ),
    usersOverTime,
    listingsByCategory,
    listingsByStatus,
    transactionsByStatus,
    recentAdminActivity,
  };
}
