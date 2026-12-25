import type { ReportReason } from '@/features/listings';

export interface BlockedUserEntry {
  blockedId: string;
  blockedAt: string;
  fullName: string;
  avatarUrl: string | null;
}

export interface SubmitReportInput {
  targetListingId?: string | null;
  targetUserId?: string | null;
  targetConversationId?: string | null;
  reason: ReportReason;
  details?: string;
}

export interface SafetyServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}
