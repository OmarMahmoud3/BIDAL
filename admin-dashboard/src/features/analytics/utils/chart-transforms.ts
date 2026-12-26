import type {
  AdvancedAnalyticsRaw,
  AdvancedAnalyticsView,
  AnalyticsDateFilterInput,
  CategoryDistributionPoint,
  ComparisonDelta,
  DailySeriesChartPoint,
  LabeledDistributionPoint,
  NormalizedAnalyticsRange,
  TransactionTrendChartPoint,
  TransactionTypeMetric,
  UserGrowthChartPoint,
} from "../types/analytics.types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 365;

const LISTING_MODE_LABELS: Record<string, string> = {
  sale: "عرض بيع (إعلان)",
  exchange: "تبادل",
  free: "إهداء مجاني",
};

const TRANSACTION_TYPE_LABELS: Record<string, string> = {
  sale: "تأكيد بيع (خارج المنصة)",
  exchange: "تأكيد تبادل",
  free: "تأكيد إهداء",
};

const REPORT_STATUS_LABELS: Record<string, string> = {
  open: "مفتوح",
  in_review: "قيد المراجعة",
  resolved: "تم الحل",
  dismissed: "مغلق / مرفوض",
};

const REPORT_REASON_LABELS: Record<string, string> = {
  spam: "محتوى مزعج",
  fraud: "اشتباه احتيال",
  inappropriate: "محتوى غير لائق",
  misleading: "معلومات مضللة",
  harassment: "إساءة أو مضايقة",
  prohibited: "منتج مخالف",
  other: "أخرى",
};

function parseValidDateOnly(value: string | null | undefined): Date | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== trimmed) return null;
  return date;
}

/**
 * Validates and normalizes YYYY-MM-DD filters into a safe UTC window (max 365 days).
 */
export function normalizeAnalyticsDateRange(
  input: AnalyticsDateFilterInput
): NormalizedAnalyticsRange {
  let fromObj = parseValidDateOnly(input.from);
  let toObj = parseValidDateOnly(input.to);

  if (fromObj && toObj && fromObj.getTime() > toObj.getTime()) {
    const tmp = fromObj;
    fromObj = toObj;
    toObj = tmp;
  }

  if (fromObj && toObj) {
    const diffDays = Math.floor((toObj.getTime() - fromObj.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays > MAX_RANGE_DAYS) {
      fromObj = new Date(toObj.getTime() - MAX_RANGE_DAYS * 24 * 60 * 60 * 1000);
    }
  }

  const fromDate = fromObj ? fromObj.toISOString().slice(0, 10) : "";
  const toDate = toObj ? toObj.toISOString().slice(0, 10) : "";

  return {
    fromIso: fromObj ? `${fromDate}T00:00:00.000Z` : null,
    toIso: toObj ? `${toDate}T23:59:59.999Z` : null,
    fromDate,
    toDate,
    isFiltered: Boolean(fromObj || toObj),
  };
}

export function calculateSharePercent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part <= 0) {
    return 0;
  }
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Computes a statistically meaningful period-over-period delta.
 * When previous === 0, returns deltaPercent: null instead of Infinity or misleading +100%.
 */
export function computeComparisonDelta(current: number, previous: number): ComparisonDelta {
  if (previous <= 0) {
    if (current === 0) {
      return {
        current,
        previous,
        deltaPercent: 0,
        direction: "neutral",
        labelAr: "بدون تغير عن الفترة السابقة",
      };
    }
    return {
      current,
      previous,
      deltaPercent: null,
      direction: "neutral",
      labelAr: "لا توجد بيانات مقارنة سابقة",
    };
  }

  const rawPercent = ((current - previous) / previous) * 100;
  const rounded = Math.round(rawPercent * 10) / 10;

  if (rounded > 0) {
    return {
      current,
      previous,
      deltaPercent: rounded,
      direction: "up",
      labelAr: `+${rounded}% مقارنة بالفترة السابقة (${previous})`,
    };
  }
  if (rounded < 0) {
    return {
      current,
      previous,
      deltaPercent: rounded,
      direction: "down",
      labelAr: `${rounded}% مقارنة بالفترة السابقة (${previous})`,
    };
  }
  return {
    current,
    previous,
    deltaPercent: 0,
    direction: "neutral",
    labelAr: `0% مقارنة بالفترة السابقة (${previous})`,
  };
}

export function formatShortDateLabel(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function getListingModeLabelAr(mode: string): string {
  return LISTING_MODE_LABELS[mode] ?? mode;
}

export function getTransactionTypeLabelAr(type: string): string {
  return TRANSACTION_TYPE_LABELS[type] ?? type;
}

export function getReportStatusLabelAr(status: string): string {
  return REPORT_STATUS_LABELS[status] ?? status;
}

export function getReportReasonLabelAr(reason: string): string {
  return REPORT_REASON_LABELS[reason] ?? reason;
}

export function transformAdvancedAnalytics(
  raw: AdvancedAnalyticsRaw,
  appliedRange: NormalizedAnalyticsRange
): AdvancedAnalyticsView {
  let runningUsers = raw.summary.usersBeforeRange;
  const userGrowthSeries: UserGrowthChartPoint[] = raw.userRegistrationsDaily.map((pt) => {
    runningUsers += pt.count;
    return {
      date: pt.date,
      label: formatShortDateLabel(pt.date),
      newUsers: pt.count,
      cumulativeUsers: runningUsers,
    };
  });

  const listingsTrendSeries: DailySeriesChartPoint[] = raw.listingsCreatedDaily.map((pt) => ({
    date: pt.date,
    label: formatShortDateLabel(pt.date),
    count: pt.count,
  }));

  const categoryTotal = raw.listingsByCategory.reduce((s, item) => s + item.count, 0);
  const listingsByCategory: CategoryDistributionPoint[] = raw.listingsByCategory.map((item) => ({
    categoryId: item.categoryId,
    nameAr: item.nameAr,
    count: item.count,
    sharePercent: calculateSharePercent(item.count, categoryTotal),
  }));

  const modeTotal = raw.listingsByMode.reduce((s, item) => s + item.count, 0);
  const listingsByMode: LabeledDistributionPoint[] = raw.listingsByMode.map((item) => ({
    key: item.mode,
    labelAr: getListingModeLabelAr(item.mode),
    count: item.count,
    sharePercent: calculateSharePercent(item.count, modeTotal),
  }));

  const transactionsTrendSeries: TransactionTrendChartPoint[] = raw.transactionsDaily.map((pt) => ({
    date: pt.date,
    label: formatShortDateLabel(pt.date),
    created: pt.createdCount,
    completed: pt.completedCount,
  }));

  const transactionsByType: TransactionTypeMetric[] = raw.transactionsByType.map((item) => ({
    type: item.type,
    labelAr: getTransactionTypeLabelAr(item.type),
    totalCount: item.totalCount,
    completedCount: item.completedCount,
    completionRatePercent: calculateSharePercent(item.completedCount, item.totalCount),
  }));

  const reportsTrendSeries: DailySeriesChartPoint[] = raw.reportsDaily.map((pt) => ({
    date: pt.date,
    label: formatShortDateLabel(pt.date),
    count: pt.count,
  }));

  const reportStatusTotal = raw.reportsByStatus.reduce((s, item) => s + item.count, 0);
  const reportsByStatus: LabeledDistributionPoint[] = raw.reportsByStatus.map((item) => ({
    key: item.status,
    labelAr: getReportStatusLabelAr(item.status),
    count: item.count,
    sharePercent: calculateSharePercent(item.count, reportStatusTotal),
  }));

  const reportReasonTotal = raw.reportsByReason.reduce((s, item) => s + item.count, 0);
  const reportsByReason: LabeledDistributionPoint[] = raw.reportsByReason.map((item) => ({
    key: item.reason,
    labelAr: getReportReasonLabelAr(item.reason),
    count: item.count,
    sharePercent: calculateSharePercent(item.count, reportReasonTotal),
  }));

  return {
    appliedRange,
    effectiveRange: raw.range,
    summary: {
      totalUsers: raw.summary.totalUsers,
      activeListings: raw.summary.activeListings,
      openReportsNow: raw.summary.openReportsNow,
      newUsers: computeComparisonDelta(raw.summary.newUsers, raw.summary.prevNewUsers),
      newListings: computeComparisonDelta(raw.summary.newListings, raw.summary.prevNewListings),
      transactionsCompleted: computeComparisonDelta(
        raw.summary.transactionsCompleted,
        raw.summary.prevTransactionsCompleted
      ),
      reportsCreated: computeComparisonDelta(
        raw.summary.reportsCreated,
        raw.summary.prevReportsCreated
      ),
      transactionCompletionRatePercent: calculateSharePercent(
        raw.summary.transactionsCompleted,
        raw.summary.transactionsCreated
      ),
    },
    userGrowthSeries,
    listingsTrendSeries,
    listingsByCategory,
    listingsByMode,
    transactionsTrendSeries,
    transactionsByType,
    reportsTrendSeries,
    reportsByStatus,
    reportsByReason,
    moderationPerformance: {
      reviewedInRange: raw.moderationPerformance.reviewedInRange,
      resolvedInRange: raw.moderationPerformance.resolvedInRange,
      dismissedInRange: raw.moderationPerformance.dismissedInRange,
      openBacklog: raw.moderationPerformance.openBacklog,
      resolutionSharePercent: calculateSharePercent(
        raw.moderationPerformance.resolvedInRange,
        raw.moderationPerformance.reviewedInRange
      ),
      avgResolutionHours: raw.moderationPerformance.avgResolutionHours,
      medianResolutionHours: raw.moderationPerformance.medianResolutionHours,
    },
  };
}
