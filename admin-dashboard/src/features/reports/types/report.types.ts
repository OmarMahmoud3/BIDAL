export const REPORT_STATUSES = ["open", "reviewing", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_TRANSITION_TARGETS = ["reviewing", "resolved", "dismissed"] as const;
export type ReportTransitionTarget = (typeof REPORT_TRANSITION_TARGETS)[number];

export const REPORT_REASONS = [
  "spam",
  "inappropriate",
  "scam",
  "wrong_category",
  "already_sold",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type ReportPriority = (typeof REPORT_PRIORITIES)[number];

export type ReportTargetType = "listing" | "user" | "conversation";

export interface ReportUserRef {
  id: string;
  fullName: string;
  governorate: string | null;
  accountStatus: string;
}

export interface ReportListingRef {
  id: string;
  title: string;
  status: string;
  ownerId: string;
  updatedAt: string;
}

export interface ReportModerationEvent {
  id: string;
  action: string;
  actorRole: string;
  reason: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  createdAt: string;
}

export interface AdminReportListItem {
  id: string;
  reason: ReportReason;
  status: ReportStatus;
  priority: ReportPriority;
  targetType: ReportTargetType;
  targetListingId: string | null;
  targetListingTitle: string | null;
  targetUserId: string | null;
  targetUserName: string | null;
  hasConversationTarget: boolean;
  reporterId: string;
  reporterName: string;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface AdminReportDetail {
  id: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  priority: ReportPriority;
  resolutionNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  targetConversationId: string | null;
  reporter: ReportUserRef | null;
  targetUser: ReportUserRef | null;
  targetListing: ReportListingRef | null;
  moderationHistory: ReportModerationEvent[];
}

export interface AdminReportListFilters {
  status?: string | null;
  reason?: string | null;
  priority?: string | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}

export interface NormalizedReportListFilters {
  status: ReportStatus | "all";
  reason: ReportReason | "all";
  priority: ReportPriority | "all";
  search: string;
  page: number;
  pageSize: number;
}

export interface PaginatedReportsResult {
  items: AdminReportListItem[];
  total: number;
  page: number;
  pageSize: number;
  filters: NormalizedReportListFilters;
}

export interface TransitionedReportResult {
  reportId: string;
  status: ReportStatus;
  priority: ReportPriority;
  resolutionNote: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}
