export const USER_ACCOUNT_STATUSES = ["active", "suspended", "banned"] as const;

export type UserAccountStatus = (typeof USER_ACCOUNT_STATUSES)[number];

export interface AdminUserListItem {
  id: string;
  fullName: string;
  governorate: string | null;
  city: string | null;
  educationStage: string | null;
  gradeLevel: string | null;
  avatarUrl: string | null;
  accountStatus: UserAccountStatus;
  suspendedAt: string | null;
  createdAt: string;
  listingsCount: number;
  reportsAgainstCount: number;
}

export interface AdminUserActivitySummary {
  totalListings: number;
  activeListings: number;
  completedTransactions: number;
  reportsAgainstCount: number;
  reportsFiledCount: number;
  ratingsCount: number;
  averageRating: number | null;
}

export interface AdminUserDetail {
  id: string;
  fullName: string;
  governorate: string | null;
  city: string | null;
  educationStage: string | null;
  gradeLevel: string | null;
  bio: string | null;
  avatarUrl: string | null;
  accountStatus: UserAccountStatus;
  suspendedAt: string | null;
  suspensionReason: string | null;
  createdAt: string;
  updatedAt: string;
  isActiveAdmin: boolean;
  activity: AdminUserActivitySummary;
}

export interface AdminUserListFilters {
  search?: string | null;
  status?: string | null;
  governorate?: string | null;
  page?: number;
  pageSize?: number;
}

export interface NormalizedUserListFilters {
  search: string;
  status: UserAccountStatus | "all";
  governorate: string;
  page: number;
  pageSize: number;
}

export interface PaginatedUsersResult {
  items: AdminUserListItem[];
  total: number;
  page: number;
  pageSize: number;
  filters: NormalizedUserListFilters;
}

export interface UpdatedUserStatusResult {
  userId: string;
  accountStatus: UserAccountStatus;
  suspendedAt: string | null;
  suspensionReason: string | null;
  updatedAt: string;
}
