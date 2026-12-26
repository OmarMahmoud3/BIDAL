export interface AnalyticsDateFilterInput {
  from?: string | null;
  to?: string | null;
}

export interface NormalizedAnalyticsRange {
  fromIso: string | null;
  toIso: string | null;
  fromDate: string;
  toDate: string;
  isFiltered: boolean;
}

export interface AnalyticsRawRange {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
}

export interface AnalyticsRawSummary {
  totalUsers: number;
  usersBeforeRange: number;
  newUsers: number;
  prevNewUsers: number;
  newListings: number;
  prevNewListings: number;
  activeListings: number;
  transactionsCreated: number;
  prevTransactionsCreated: number;
  transactionsCompleted: number;
  prevTransactionsCompleted: number;
  reportsCreated: number;
  prevReportsCreated: number;
  openReportsNow: number;
}

export interface RawDailyCount {
  date: string;
  count: number;
}

export interface RawCategoryCount {
  categoryId: string | null;
  nameAr: string;
  count: number;
}

export interface RawModeCount {
  mode: string;
  count: number;
}

export interface RawTransactionDailyCount {
  date: string;
  createdCount: number;
  completedCount: number;
}

export interface RawTransactionTypeCount {
  type: string;
  totalCount: number;
  completedCount: number;
}

export interface RawStatusCount {
  status: string;
  count: number;
}

export interface RawReasonCount {
  reason: string;
  count: number;
}

export interface RawModerationPerformance {
  reviewedInRange: number;
  resolvedInRange: number;
  dismissedInRange: number;
  openBacklog: number;
  avgResolutionHours: number | null;
  medianResolutionHours: number | null;
}

export interface AdvancedAnalyticsRaw {
  range: AnalyticsRawRange;
  summary: AnalyticsRawSummary;
  userRegistrationsDaily: RawDailyCount[];
  listingsCreatedDaily: RawDailyCount[];
  listingsByCategory: RawCategoryCount[];
  listingsByMode: RawModeCount[];
  transactionsDaily: RawTransactionDailyCount[];
  transactionsByType: RawTransactionTypeCount[];
  reportsDaily: RawDailyCount[];
  reportsByStatus: RawStatusCount[];
  reportsByReason: RawReasonCount[];
  moderationPerformance: RawModerationPerformance;
}

export interface ComparisonDelta {
  current: number;
  previous: number;
  deltaPercent: number | null;
  direction: "up" | "down" | "neutral";
  labelAr: string;
}

export interface UserGrowthChartPoint {
  date: string;
  label: string;
  newUsers: number;
  cumulativeUsers: number;
}

export interface DailySeriesChartPoint {
  date: string;
  label: string;
  count: number;
}

export interface TransactionTrendChartPoint {
  date: string;
  label: string;
  created: number;
  completed: number;
}

export interface CategoryDistributionPoint {
  categoryId: string | null;
  nameAr: string;
  count: number;
  sharePercent: number;
}

export interface LabeledDistributionPoint {
  key: string;
  labelAr: string;
  count: number;
  sharePercent: number;
}

export interface TransactionTypeMetric {
  type: string;
  labelAr: string;
  totalCount: number;
  completedCount: number;
  completionRatePercent: number;
}

export interface ModerationPerformanceView {
  reviewedInRange: number;
  resolvedInRange: number;
  dismissedInRange: number;
  openBacklog: number;
  resolutionSharePercent: number;
  avgResolutionHours: number | null;
  medianResolutionHours: number | null;
}

export interface AdvancedAnalyticsView {
  appliedRange: NormalizedAnalyticsRange;
  effectiveRange: AnalyticsRawRange;
  summary: {
    totalUsers: number;
    activeListings: number;
    openReportsNow: number;
    newUsers: ComparisonDelta;
    newListings: ComparisonDelta;
    transactionsCompleted: ComparisonDelta;
    reportsCreated: ComparisonDelta;
    transactionCompletionRatePercent: number;
  };
  userGrowthSeries: UserGrowthChartPoint[];
  listingsTrendSeries: DailySeriesChartPoint[];
  listingsByCategory: CategoryDistributionPoint[];
  listingsByMode: LabeledDistributionPoint[];
  transactionsTrendSeries: TransactionTrendChartPoint[];
  transactionsByType: TransactionTypeMetric[];
  reportsTrendSeries: DailySeriesChartPoint[];
  reportsByStatus: LabeledDistributionPoint[];
  reportsByReason: LabeledDistributionPoint[];
  moderationPerformance: ModerationPerformanceView;
}
