"use client";

import { AlertCircle, Ban, CheckCircle2, PauseCircle, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";

import { setUserAccountStatusAction } from "../actions/users.actions";
import type { UserAccountStatus } from "../types/user.types";

interface UserModerationPanelProps {
  userId: string;
  fullName: string;
  currentStatus: UserAccountStatus;
  isActiveAdmin: boolean;
}

interface PendingActionConfig {
  targetStatus: UserAccountStatus;
  title: string;
  description: string;
  confirmLabel: string;
  variant: "default" | "destructive";
}

export function UserModerationPanel({
  userId,
  fullName,
  currentStatus,
  isActiveAdmin,
}: UserModerationPanelProps) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [pendingAction, setPendingAction] = React.useState<PendingActionConfig | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  const requestAction = (config: PendingActionConfig) => {
    setFeedback(null);
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      setReasonError("يجب كتابة سبب واضح للإجراء بين 3 و500 حرف قبل المتابعة.");
      return;
    }
    setReasonError(null);
    setPendingAction(config);
  };

  const confirmModeration = () => {
    if (!pendingAction) return;

    startTransition(async () => {
      const res = await setUserAccountStatusAction({
        targetUserId: userId,
        status: pendingAction.targetStatus,
        reason: reason.trim(),
      });

      setPendingAction(null);

      if (!res.ok) {
        setFeedback({ type: "error", message: res.message });
        return;
      }

      setReason("");
      setFeedback({
        type: "success",
        message: "تم تحديث حالة الحساب وتسجيل العملية في سجل التدقيق بنجاح.",
      });
      router.refresh();
    });
  };

  return (
    <Card className="border-border shadow-xs">
      <CardHeader>
        <CardTitle className="text-base">إجراءات الإشراف على الحساب</CardTitle>
        <CardDescription>
          كل إجراء يتطلب سببًا موثّقًا وتأكيدًا صريحًا، ويُسجّل تلقائيًا في سجل التدقيق غير القابل للتعديل.
          لا يُسمح بحذف الحسابات من هذه الواجهة.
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

        {isActiveAdmin ? (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs leading-relaxed text-foreground">
            هذا الحساب مرتبط بدور مشرف نشط. لإلغاء صلاحيات المشرف، تُستخدم إجراءات إدارة المشرفين
            المخصصة.
          </p>
        ) : null}

        <FormField
          id="moderation-reason"
          label="سبب الإجراء الإداري"
          required
          hint="يُحفظ هذا السبب في سجل التدقيق (3 إلى 500 حرف)."
          error={reasonError ?? undefined}
        >
          <Textarea
            id="moderation-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="اذكر السبب الواضح لإيقاف أو حظر أو استعادة الحساب..."
            disabled={isSubmitting}
            aria-invalid={Boolean(reasonError)}
          />
        </FormField>

        <div className="flex flex-wrap items-center gap-2">
          {currentStatus !== "suspended" ? (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() =>
                requestAction({
                  targetStatus: "suspended",
                  title: "تأكيد إيقاف الحساب مؤقتًا",
                  description: `سيتم تغيير حالة حساب "${fullName}" إلى "موقوف" مع توثيق السبب في سجل التدقيق.`,
                  confirmLabel: "تأكيد الإيقاف",
                  variant: "destructive",
                })
              }
            >
              <PauseCircle className="h-4 w-4" aria-hidden="true" />
              <span>إيقاف مؤقت</span>
            </Button>
          ) : null}

          {currentStatus !== "banned" ? (
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() =>
                requestAction({
                  targetStatus: "banned",
                  title: "تأكيد حظر الحساب",
                  description: `سيتم تغيير حالة حساب "${fullName}" إلى "محظور" مع توثيق السبب في سجل التدقيق.`,
                  confirmLabel: "تأكيد الحظر",
                  variant: "destructive",
                })
              }
            >
              <Ban className="h-4 w-4" aria-hidden="true" />
              <span>حظر الحساب</span>
            </Button>
          ) : null}

          {currentStatus !== "active" ? (
            <Button
              type="button"
              variant="default"
              disabled={isSubmitting}
              onClick={() =>
                requestAction({
                  targetStatus: "active",
                  title: "تأكيد استعادة الحساب",
                  description: `سيتم إعادة تفعيل حساب "${fullName}" إلى الحالة "نشط" وتوثيق الاستعادة في سجل التدقيق.`,
                  confirmLabel: "تأكيد الاستعادة",
                  variant: "default",
                })
              }
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>استعادة الحساب</span>
            </Button>
          ) : null}
        </div>
      </CardContent>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        title={pendingAction?.title ?? ""}
        description={pendingAction?.description ?? ""}
        confirmLabel={pendingAction?.confirmLabel ?? "تأكيد"}
        variant={pendingAction?.variant ?? "default"}
        loading={isSubmitting}
        onConfirm={confirmModeration}
      />
    </Card>
  );
}
