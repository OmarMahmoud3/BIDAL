"use client";

import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  EyeOff,
  PauseCircle,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { moderateListingAction } from "@/features/listings/actions/listings.actions";
import { setUserAccountStatusAction } from "@/features/users/actions/users.actions";

import { transitionReportAction } from "../actions/reports.actions";
import { canTransitionReportStatus } from "../schemas/report-moderation.schema";
import {
  REPORT_PRIORITIES,
  type AdminReportDetail,
  type ReportPriority,
  type ReportTransitionTarget,
} from "../types/report.types";
import { getReportPriorityMeta } from "../utils/report-helpers";

interface ReportModerationPanelProps {
  report: AdminReportDetail;
  canResolve: boolean;
  canModerateListing: boolean;
  canSuspendUser: boolean;
}

type PendingAction =
  | {
      kind: "report_transition";
      targetStatus: ReportTransitionTarget;
      title: string;
      description: string;
      confirmLabel: string;
      variant: "default" | "destructive";
    }
  | {
      kind: "hide_listing";
      listingId: string;
      updatedAt: string;
      title: string;
      description: string;
      confirmLabel: string;
      variant: "destructive";
    }
  | {
      kind: "suspend_user";
      userId: string;
      title: string;
      description: string;
      confirmLabel: string;
      variant: "destructive";
    };

export function ReportModerationPanel({
  report,
  canResolve,
  canModerateListing,
  canSuspendUser,
}: ReportModerationPanelProps) {
  const router = useRouter();
  const [note, setNote] = React.useState(report.resolutionNote ?? "");
  const [priority, setPriority] = React.useState<ReportPriority>(report.priority);
  const [noteError, setNoteError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [pending, setPending] = React.useState<PendingAction | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  const isTerminal = report.status === "resolved" || report.status === "dismissed";

  const validateNote = (required: boolean): boolean => {
    const trimmed = note.trim();
    if (required && (trimmed.length < 3 || trimmed.length > 500)) {
      setNoteError("يجب كتابة ملاحظة/سبب واضح بين 3 و500 حرف قبل تنفيذ هذا الإجراء.");
      return false;
    }
    if (!required && trimmed.length > 0 && (trimmed.length < 3 || trimmed.length > 500)) {
      setNoteError("الملاحظة يجب أن تكون بين 3 و500 حرف عند كتابتها.");
      return false;
    }
    setNoteError(null);
    return true;
  };

  const requestAction = (action: PendingAction, requireNote: boolean) => {
    setFeedback(null);
    if (!validateNote(requireNote)) return;
    setPending(action);
  };

  const executeConfirmedAction = () => {
    if (!pending) return;

    startTransition(async () => {
      if (pending.kind === "report_transition") {
        const res = await transitionReportAction({
          reportId: report.id,
          newStatus: pending.targetStatus,
          resolutionNote: note.trim() || undefined,
          priority,
          expectedUpdatedAt: report.updatedAt,
        });
        setPending(null);
        if (!res.ok) {
          setFeedback({ type: "error", message: res.message });
          return;
        }
        setFeedback({
          type: "success",
          message: "تم تحديث حالة البلاغ وتوثيق القرار في سجل التدقيق بنجاح.",
        });
        router.refresh();
        return;
      }

      if (pending.kind === "hide_listing") {
        const res = await moderateListingAction({
          listingId: pending.listingId,
          newStatus: "rejected",
          reason: note.trim(),
          expectedUpdatedAt: pending.updatedAt,
        });
        setPending(null);
        if (!res.ok) {
          setFeedback({ type: "error", message: res.message });
          return;
        }
        setFeedback({
          type: "success",
          message: "تم إخفاء/رفض الإعلان المبلّغ عنه وتوثيق القرار في سجل التدقيق.",
        });
        router.refresh();
        return;
      }

      const res = await setUserAccountStatusAction({
        targetUserId: pending.userId,
        status: "suspended",
        reason: note.trim(),
      });
      setPending(null);
      if (!res.ok) {
        setFeedback({ type: "error", message: res.message });
        return;
      }
      setFeedback({
        type: "success",
        message: "تم إيقاف حساب المستخدم المبلّغ عنه وتوثيق الإجراء في سجل التدقيق.",
      });
      router.refresh();
    });
  };

  if (!canResolve && !canModerateListing && !canSuspendUser) {
    return (
      <Card className="border-border bg-surface-subtle/60">
        <CardContent className="p-4 text-xs text-muted-foreground">
          حسابك يملك صلاحية قراءة البلاغات فقط (<span dir="ltr">reports.read</span>). اتخاذ قرارات
          الإشراف يتطلب صلاحيات <span dir="ltr">reports.resolve</span> أو{" "}
          <span dir="ltr">listings.moderate</span> أو <span dir="ltr">users.suspend</span>.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border shadow-xs">
      <CardHeader>
        <CardTitle className="text-base">سير عمل قرار الإشراف</CardTitle>
        <CardDescription>
          كل قرار يخضع للتحقق من صلاحيته المحددة على الخادم وآلة الحالات المعتمدة مع سجل تدقيق ذري.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {feedback ? (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={
              feedback.type === "error"
                ? "flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive"
                : "flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-foreground"
            }
          >
            {feedback.type === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {isTerminal ? (
          <p className="rounded-lg border border-border bg-surface-subtle p-3 text-xs text-muted-foreground">
            هذا البلاغ في حالة نهائية ({report.status === "resolved" ? "تم الحل" : "مغلق"}) ولا يمكن
            إعادة معالجته لمنع التكرار وتضارب القرارات.
          </p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          {canResolve && !isTerminal ? (
            <FormField id="report-priority-select" label="أولوية البلاغ">
              <Select
                id="report-priority-select"
                value={priority}
                disabled={isSubmitting}
                onChange={(e) => setPriority(e.target.value as ReportPriority)}
              >
                {REPORT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {getReportPriorityMeta(p).labelAr}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}

          <FormField
            id="report-resolution-note"
            label="ملاحظة القرار / سبب الإجراء"
            required
            hint="مطلوبة (3 إلى 500 حرف) للحل أو الإغلاق أو إخفاء الإعلان أو إيقاف المستخدم."
            error={noteError ?? undefined}
            className={canResolve && !isTerminal ? "md:col-span-2" : "md:col-span-3"}
          >
            <Textarea
              id="report-resolution-note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                if (noteError) setNoteError(null);
              }}
              placeholder="اكتب ملخص المراجعة أو سبب الإجراء المتخذ..."
              disabled={isSubmitting}
              aria-invalid={Boolean(noteError)}
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canResolve && canTransitionReportStatus(report.status, "reviewing") ? (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() =>
                requestAction(
                  {
                    kind: "report_transition",
                    targetStatus: "reviewing",
                    title: "بدء مراجعة البلاغ",
                    description: "سيتم تحويل حالة البلاغ إلى قيد المراجعة وتوثيق ذلك في السجل.",
                    confirmLabel: "بدء المراجعة",
                    variant: "default",
                  },
                  false
                )
              }
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>بدء المراجعة</span>
            </Button>
          ) : null}

          {canResolve && canTransitionReportStatus(report.status, "resolved") ? (
            <Button
              type="button"
              variant="default"
              disabled={isSubmitting}
              onClick={() =>
                requestAction(
                  {
                    kind: "report_transition",
                    targetStatus: "resolved",
                    title: "تأكيد حل البلاغ",
                    description:
                      "سيتم إغلاق البلاغ بحالة «تم الحل» بشكل نهائي مع حفظ ملاحظة القرار.",
                    confirmLabel: "تأكيد الحل",
                    variant: "default",
                  },
                  true
                )
              }
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>حل البلاغ</span>
            </Button>
          ) : null}

          {canResolve && canTransitionReportStatus(report.status, "dismissed") ? (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() =>
                requestAction(
                  {
                    kind: "report_transition",
                    targetStatus: "dismissed",
                    title: "تأكيد إغلاق البلاغ",
                    description: "سيتم إغلاق البلاغ دون إجراء بحالة نهائية مع توثيق السبب.",
                    confirmLabel: "تأكيد الإغلاق",
                    variant: "destructive",
                  },
                  true
                )
              }
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>إغلاق البلاغ</span>
            </Button>
          ) : null}

          {canModerateListing &&
          report.targetListing &&
          report.targetListing.status !== "rejected" ? (
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() =>
                requestAction(
                  {
                    kind: "hide_listing",
                    listingId: report.targetListing!.id,
                    updatedAt: report.targetListing!.updatedAt,
                    title: "إخفاء الإعلان المبلّغ عنه",
                    description: `سيتم رفض وإخفاء الإعلان "${report.targetListing!.title}" بصلاحية listings.moderate وتوثيق القرار.`,
                    confirmLabel: "إخفاء الإعلان",
                    variant: "destructive",
                  },
                  true
                )
              }
            >
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              <span>إخفاء الإعلان المبلّغ عنه</span>
            </Button>
          ) : null}

          {canSuspendUser && report.targetUser && report.targetUser.accountStatus === "active" ? (
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() =>
                requestAction(
                  {
                    kind: "suspend_user",
                    userId: report.targetUser!.id,
                    title: "إيقاف المستخدم المبلّغ عنه",
                    description: `سيتم إيقاف حساب "${report.targetUser!.fullName}" بصلاحية users.suspend وتوثيق القرار.`,
                    confirmLabel: "إيقاف المستخدم",
                    variant: "destructive",
                  },
                  true
                )
              }
            >
              <PauseCircle className="h-4 w-4" aria-hidden="true" />
              <span>إيقاف المستخدم المبلّغ عنه</span>
            </Button>
          ) : null}
        </div>
      </CardContent>

      <ConfirmDialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.title ?? ""}
        description={pending?.description ?? ""}
        confirmLabel={pending?.confirmLabel ?? "تأكيد"}
        variant={pending?.variant ?? "default"}
        loading={isSubmitting}
        onConfirm={executeConfirmedAction}
      />
    </Card>
  );
}
