"use client";

import { AlertCircle, Archive, CheckCircle2, EyeOff, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";

import { moderateListingAction } from "../actions/listings.actions";
import type { ListingModerationTargetStatus, ListingStatus } from "../types/listing.types";

interface ListingModerationPanelProps {
  listingId: string;
  title: string;
  currentStatus: ListingStatus;
  updatedAt: string;
}

interface PendingDecision {
  newStatus: ListingModerationTargetStatus;
  dialogTitle: string;
  dialogDescription: string;
  confirmLabel: string;
  variant: "default" | "destructive";
}

export function ListingModerationPanel({
  listingId,
  title,
  currentStatus,
  updatedAt,
}: ListingModerationPanelProps) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [pending, setPending] = React.useState<PendingDecision | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  const canRestore =
    currentStatus !== "active" && currentStatus !== "sold" && currentStatus !== "completed";

  const requestDecision = (decision: PendingDecision) => {
    setFeedback(null);
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      setReasonError("يجب كتابة سبب واضح لقرار الإشراف بين 3 و500 حرف.");
      return;
    }
    setReasonError(null);
    setPending(decision);
  };

  const confirmDecision = () => {
    if (!pending) return;

    startTransition(async () => {
      const res = await moderateListingAction({
        listingId,
        newStatus: pending.newStatus,
        reason: reason.trim(),
        expectedUpdatedAt: updatedAt,
      });

      setPending(null);

      if (!res.ok) {
        setFeedback({ type: "error", message: res.message });
        return;
      }

      setReason("");
      setFeedback({
        type: "success",
        message: "تم تنفيذ قرار الإشراف وتوثيقه في سجل التدقيق بنجاح.",
      });
      router.refresh();
    });
  };

  return (
    <Card className="border-border shadow-xs">
      <CardHeader>
        <CardTitle className="text-base">إجراءات الإشراف على الإعلان</CardTitle>
        <CardDescription>
          تُطبّق السياسة غير التدميرية (إخفاء بالرفض أو الأرشفة أو الاستعادة) مع سبب إلزامي وتأكيد
          وتسجيل في سجل التدقيق دون حذف دائم يفقد سجل البلاغات والمعاملات.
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

        <FormField
          id="listing-moderation-reason"
          label="سبب قرار الإشراف"
          required
          hint="يُحفظ هذا السبب في سجل الإشراف والتدقيق (3 إلى 500 حرف)."
          error={reasonError ?? undefined}
        >
          <Textarea
            id="listing-moderation-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="اذكر سبب رفض أو أرشفة أو استعادة الإعلان..."
            disabled={isSubmitting}
            aria-invalid={Boolean(reasonError)}
          />
        </FormField>

        <div className="flex flex-wrap items-center gap-2">
          {currentStatus !== "rejected" ? (
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() =>
                requestDecision({
                  newStatus: "rejected",
                  dialogTitle: "تأكيد رفض وإخفاء الإعلان",
                  dialogDescription: `سيتم تغيير حالة الإعلان "${title}" إلى "مرفوض" وإخفاؤه من المنصة مع توثيق السبب.`,
                  confirmLabel: "تأكيد الرفض",
                  variant: "destructive",
                })
              }
            >
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              <span>رفض وإخفاء</span>
            </Button>
          ) : null}

          {currentStatus !== "archived" ? (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() =>
                requestDecision({
                  newStatus: "archived",
                  dialogTitle: "تأكيد أرشفة الإعلان",
                  dialogDescription: `سيتم أرشفة الإعلان "${title}" وإخفاؤه من القوائم النشطة دون حذفه نهائيًا.`,
                  confirmLabel: "تأكيد الأرشفة",
                  variant: "destructive",
                })
              }
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              <span>أرشفة</span>
            </Button>
          ) : null}

          {canRestore ? (
            <Button
              type="button"
              variant="default"
              disabled={isSubmitting}
              onClick={() =>
                requestDecision({
                  newStatus: "active",
                  dialogTitle: "تأكيد استعادة الإعلان",
                  dialogDescription: `سيتم إعادة الإعلان "${title}" إلى الحالة "نشط" وإتاحته مجددًا للطلاب.`,
                  confirmLabel: "تأكيد الاستعادة",
                  variant: "default",
                })
              }
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>استعادة للنشاط</span>
            </Button>
          ) : null}
        </div>
      </CardContent>

      <ConfirmDialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.dialogTitle ?? ""}
        description={pending?.dialogDescription ?? ""}
        confirmLabel={pending?.confirmLabel ?? "تأكيد"}
        variant={pending?.variant ?? "default"}
        loading={isSubmitting}
        onConfirm={confirmDecision}
      />
    </Card>
  );
}
