"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { deleteNotificationCampaignAction } from "../actions/notifications.actions";

export interface DeleteCampaignCardProps {
  campaignId: string;
  campaignTitle: string;
  totalNotifications: number;
  canDelete: boolean;
}

export function DeleteCampaignCard({
  campaignId,
  campaignTitle,
  totalNotifications,
  canDelete,
}: DeleteCampaignCardProps) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  if (!canDelete) {
    return null;
  }

  const trimmedReason = reason.trim();
  const isReasonValid = trimmedReason.length >= 5 && trimmedReason.length <= 300;

  const handleOpenConfirm = () => {
    if (!isReasonValid) {
      setErrorMessage("يرجى كتابة سبب واضح للحذف (5 أحرف على الأقل).");
      return;
    }
    setErrorMessage(null);
    setConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const result = await deleteNotificationCampaignAction({
        campaignId,
        reason: trimmedReason,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        toast.error(result.message);
        setConfirmOpen(false);
        return;
      }

      toast.success(
        `تم حذف الحملة وسحب ${result.data.deletedNotificationsCount} إشعار من داخل التطبيق.`
      );
      setConfirmOpen(false);
      router.push("/notifications");
      router.refresh();
    } catch {
      const fallback = "تعذر حذف حملة الإشعارات حاليًا. حاول مرة أخرى.";
      setErrorMessage(fallback);
      toast.error(fallback);
      setConfirmOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base text-destructive">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span>حذف الحملة وسحب الإشعارات</span>
        </CardTitle>
        <CardDescription>
          سيؤدي هذا الإجراء إلى حذف سجل الحملة وإزالة جميع الإشعارات المرتبطة بها (
          {totalNotifications} إشعار) من شاشة الإشعارات داخل التطبيق لدى المستخدمين، مع تسجيل العملية
          في سجل التدقيق. ملاحظة: الإشعارات التي وصلت بالفعل إلى شريط النظام على هواتف Android لا
          يمكن سحبها عن بُعد.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="delete-campaign-reason">سبب الحذف (إلزامي للتدقيق)</Label>
          <Textarea
            id="delete-campaign-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder="مثال: تم نشر الإشعار عن طريق الخطأ أو يحتوي على موعد غير صحيح..."
            maxLength={300}
            rows={3}
            disabled={isDeleting}
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>الحد الأدنى 5 أحرف</span>
            <span>{trimmedReason.length} / 300</span>
          </div>
          {errorMessage ? (
            <p className="text-xs font-medium text-destructive" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="destructive"
            disabled={isDeleting || !isReasonValid}
            onClick={handleOpenConfirm}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>حذف الحملة وسحب الإشعارات</span>
          </Button>
        </div>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="تأكيد حذف حملة الإشعارات"
          description={`هل أنت متأكد من حذف الحملة «${campaignTitle}» وسحب جميع إشعاراتها (${totalNotifications}) من التطبيق؟ لا يمكن التراجع عن هذا الإجراء وسيتم تسجيله في سجل التدقيق.`}
          confirmLabel="تأكيد الحذف"
          cancelLabel="إلغاء"
          variant="destructive"
          loading={isDeleting}
          onConfirm={handleConfirmDelete}
        />
      </CardContent>
    </Card>
  );
}
