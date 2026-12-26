import { z } from "zod";

import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TRANSITION_TARGETS,
  type AdminReportListFilters,
  type NormalizedReportListFilters,
  type ReportPriority,
  type ReportReason,
  type ReportStatus,
  type ReportTransitionTarget,
} from "../types/report.types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_SET = new Set<string>(REPORT_STATUSES);
const REASON_SET = new Set<string>(REPORT_REASONS);
const PRIORITY_SET = new Set<string>(REPORT_PRIORITIES);

export function isValidReportUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function isReportStatus(value: unknown): value is ReportStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === "string" && REASON_SET.has(value);
}

export function isReportPriority(value: unknown): value is ReportPriority {
  return typeof value === "string" && PRIORITY_SET.has(value);
}

/**
 * Strict Report Moderation State Machine:
 * - open      -> reviewing | resolved | dismissed
 * - reviewing -> resolved | dismissed
 * - resolved  -> (terminal: no transitions allowed)
 * - dismissed -> (terminal: no transitions allowed)
 */
const ALLOWED_TRANSITIONS: Record<ReportStatus, readonly ReportTransitionTarget[]> = {
  open: ["reviewing", "resolved", "dismissed"],
  reviewing: ["resolved", "dismissed"],
  resolved: [],
  dismissed: [],
};

export function getAllowedReportTransitions(
  current: ReportStatus
): readonly ReportTransitionTarget[] {
  return ALLOWED_TRANSITIONS[current];
}

export function canTransitionReportStatus(
  current: ReportStatus,
  next: ReportTransitionTarget
): boolean {
  return ALLOWED_TRANSITIONS[current].includes(next);
}

export function normalizeReportListFilters(
  input: AdminReportListFilters = {}
): NormalizedReportListFilters {
  const status: ReportStatus | "all" = isReportStatus(input.status?.trim())
    ? (input.status!.trim() as ReportStatus)
    : "all";
  const reason: ReportReason | "all" = isReportReason(input.reason?.trim())
    ? (input.reason!.trim() as ReportReason)
    : "all";
  const priority: ReportPriority | "all" = isReportPriority(input.priority?.trim())
    ? (input.priority!.trim() as ReportPriority)
    : "all";
  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";

  const parsedPage = Number.isFinite(input.page) ? Math.floor(Number(input.page)) : 1;
  const page = Math.max(1, parsedPage);

  const parsedSize = Number.isFinite(input.pageSize) ? Math.floor(Number(input.pageSize)) : 20;
  const pageSize = Math.min(50, Math.max(1, parsedSize));

  return { status, reason, priority, search, page, pageSize };
}

export const transitionReportSchema = z
  .object({
    reportId: z.string().uuid("معرّف البلاغ غير صالح."),
    newStatus: z.enum(REPORT_TRANSITION_TARGETS, {
      error: "حالة البلاغ المستهدفة غير صالحة.",
    }),
    resolutionNote: z.string().trim().max(500, "ملاحظة القرار يجب ألا تتجاوز 500 حرف.").optional(),
    priority: z.enum(REPORT_PRIORITIES).optional(),
    expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((val, ctx) => {
    const note = val.resolutionNote?.trim() ?? "";
    if (val.newStatus === "resolved" || val.newStatus === "dismissed") {
      if (note.length < 3) {
        ctx.addIssue({
          code: "custom",
          path: ["resolutionNote"],
          message: "ملاحظة القرار إلزامية (3 أحرف على الأقل) عند حل أو إغلاق البلاغ.",
        });
      }
    } else if (note.length > 0 && note.length < 3) {
      ctx.addIssue({
        code: "custom",
        path: ["resolutionNote"],
        message: "ملاحظة المراجعة يجب ألا تقل عن 3 أحرف عند كتابتها.",
      });
    }
  });

export type TransitionReportInput = z.input<typeof transitionReportSchema>;
export type ValidatedTransitionReportInput = z.output<typeof transitionReportSchema>;
