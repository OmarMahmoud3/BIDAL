export interface OverviewDateFilterInput {
  from?: string | null;
  to?: string | null;
}

export interface NormalizedDateRange {
  fromIso: string | null;
  toIso: string | null;
  fromDate: string;
  toDate: string;
  isFiltered: boolean;
}

export interface OverviewTotals {
  totalUsers: number;
  newUsersInRange: number;
  totalListings: number;
  activeListings: number;
  listingsInRange: number;
  totalReports: number;
  openReports: number;
  totalTransactions: number;
  transactionsInRange: number;
  completedTransactions: number;
  pendingTransactions: number;
}

export interface UsersOverTimePoint {
  date: string;
  label: string;
  count: number;
}

export interface CategoryListingMetric {
  categoryId: string;
  nameAr: string;
  count: number;
  sharePercent: number;
}

export interface StatusDistributionMetric {
  status: string;
  labelAr: string;
  count: number;
  sharePercent: number;
}

export interface RecentAdminActivityItem {
  id: string;
  action: string;
  actionLabelAr: string;
  entityType: string;
  actorRole: string;
  reason: string | null;
  createdAt: string;
}

export interface OverviewRawAnalytics {
  rangeFrom: string;
  rangeTo: string;
  canReadAudit: boolean;
  totals: OverviewTotals;
  usersOverTime: Array<{ date: string; count: number }>;
  listingsByCategory: Array<{ categoryId: string; nameAr: string; count: number }>;
  listingsByStatus: Array<{ status: string; count: number }>;
  transactionsByStatus: Array<{ status: string; count: number }>;
  recentAdminActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    actorRole: string;
    reason: string | null;
    createdAt: string;
  }>;
}

export interface OverviewAnalyticsData {
  appliedRange: NormalizedDateRange;
  canReadAudit: boolean;
  totals: OverviewTotals;
  activeListingRatePercent: number;
  transactionCompletionRatePercent: number;
  usersOverTime: UsersOverTimePoint[];
  listingsByCategory: CategoryListingMetric[];
  listingsByStatus: StatusDistributionMetric[];
  transactionsByStatus: StatusDistributionMetric[];
  recentAdminActivity: RecentAdminActivityItem[];
}
