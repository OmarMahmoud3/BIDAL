"use client";

import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Eye,
  Loader2,
  Send,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";

import {
  previewNotificationAudienceAction,
  sendNotificationCampaignAction,
} from "../actions/notifications.actions";
import {
  EGYPT_GOVERNORATES,
  getNotificationTemplate,
  NOTIFICATION_TEMPLATES,
} from "../templates/notification-templates";
import type {
  AudiencePreviewResult,
  NotificationAudienceType,
  NotificationTemplateKey,
  SendNotificationCampaignResult,
} from "../types/notification.types";

export interface NotificationComposerProps {
  canMassBroadcast: boolean;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `adm-${crypto.randomUUID()}`;
  }
  return `adm-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const AUDIENCE_LABELS: Record<NotificationAudienceType, string> = {
  single_user: "مستخدم محدد (UUID)",
  governorate: "مستخدمو محافظة محددة",
  all_active_users: "جميع المستخدمين النشطين (بث عام)",
};

export function NotificationComposer({ canMassBroadcast }: NotificationComposerProps) {
  const router = useRouter();

  const [templateKey, setTemplateKey] = React.useState<NotificationTemplateKey>("custom");
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [audienceType, setAudienceType] = React.useState<NotificationAudienceType>("single_user");
  const [targetUserId, setTargetUserId] = React.useState("");
  const [targetGovernorate, setTargetGovernorate] = React.useState<string>(
    EGYPT_GOVERNORATES[0] ?? "القاهرة"
  );

  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    generateIdempotencyKey()
  );

  const [preview, setPreview] = React.useState<AudiencePreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);
  const [sendResult, setSendResult] = React.useState<SendNotificationCampaignResult | null>(null);

  function clearPreview() {
    setPreview(null);
    setPreviewError(null);
  }

  function handleTemplateChange(nextKey: NotificationTemplateKey) {
    setTemplateKey(nextKey);
    const tpl = getNotificationTemplate(nextKey);
    if (tpl && nextKey !== "custom") {
      setTitle(tpl.defaultTitle);
      setBody(tpl.defaultBody);
    }
    setSendError(null);
    setSendResult(null);
  }

  async function handlePreviewAudience() {
    setPreviewLoading(true);
    setPreviewError(null);
    setSendError(null);

    try {
      const res = await previewNotificationAudienceAction({
        audienceType,
        targetUserId: audienceType === "single_user" ? targetUserId.trim() : null,
        targetGovernorate: audienceType === "governorate" ? targetGovernorate : null,
      });

      if (!res.ok) {
        setPreview(null);
        setPreviewError(res.message);
        return;
      }

      setPreview(res.data);
    } catch {
      setPreviewError("تعذر معاينة الجمهور المستهدف حاليًا.");
    } finally {
      setPreviewLoading(false);
    }
  }

  function handleOpenConfirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSendError(null);
    setSendResult(null);

    if (title.trim().length < 3) {
      setSendError("يرجى إدخال عنوان إشعار لا يقل عن 3 أحرف.");
      return;
    }
    if (body.trim().length < 5) {
      setSendError("يرجى إدخال نص إشعار لا يقل عن 5 أحرف.");
      return;
    }
    if (audienceType === "single_user" && targetUserId.trim().length < 32) {
      setSendError("يرجى إدخال معرّف مستخدم (UUID) صحيح.");
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirmSend() {
    setSending(true);
    setSendError(null);

    try {
      const res = await sendNotificationCampaignAction({
        idempotencyKey,
        title: title.trim(),
        body: body.trim(),
        audienceType,
        targetUserId: audienceType === "single_user" ? targetUserId.trim() : null,
        targetGovernorate: audienceType === "governorate" ? targetGovernorate : null,
        templateKey,
      });

      if (!res.ok) {
        setSendError(res.message);
        setConfirmOpen(false);
        return;
      }

      setSendResult(res.data);
      setConfirmOpen(false);
      setIdempotencyKey(generateIdempotencyKey());
      router.refresh();
    } catch {
      setSendError("حدث خطأ غير متوقع أثناء جدولة حملة الإشعارات.");
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  }

  const targetSummary =
    audienceType === "single_user"
      ? `المستخدم (${targetUserId.trim() || "غير محدد"})`
      : audienceType === "governorate"
        ? `محافظة ${targetGovernorate}`
        : "جميع المستخدمين النشطين";

  const confirmDescription = preview
    ? `سيتم جدولة إشعار إداري بعنوان "${title.trim()}" إلى ${targetSummary} (${preview.eligibleCount} مستلم مؤهل). سيتم تسجيل العملية في سجل التدقيق الإداري ولا يمكن التراجع عنها.`
    : `سيتم جدولة إشعار إداري بعنوان "${title.trim()}" إلى ${targetSummary}. يُنصح بمعاينة عدد المستلمين أولًا. سيتم تسجيل العملية في سجل التدقيق الإداري ولا يمكن التراجع عنها.`;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>إنشاء وإرسال إشعار إداري</span>
          </CardTitle>
          <CardDescription>
            يُجدول الإشعار داخل نظام الإشعارات المعتمد مع احترام تفضيلات المستخدمين والحد الزمني (10
            حملات كل 15 دقيقة).
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleOpenConfirm} className="space-y-5">
            {/* Template selector */}
            <div className="space-y-1.5">
              <label htmlFor="notif-template" className="block text-sm font-medium text-foreground">
                القالب الجاهز
              </label>
              <select
                id="notif-template"
                value={templateKey}
                onChange={(e) => handleTemplateChange(e.target.value as NotificationTemplateKey)}
                className="flex h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {NOTIFICATION_TEMPLATES.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.labelAr}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {getNotificationTemplate(templateKey)?.descriptionAr}
              </p>
            </div>

            {/* Audience targeting */}
            <div className="space-y-2">
              <label htmlFor="notif-audience" className="block text-sm font-medium text-foreground">
                الجمهور المستهدف
              </label>
              <select
                id="notif-audience"
                value={audienceType}
                onChange={(e) => {
                  setAudienceType(e.target.value as NotificationAudienceType);
                  clearPreview();
                }}
                className="flex h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="single_user">{AUDIENCE_LABELS.single_user}</option>
                <option value="governorate">{AUDIENCE_LABELS.governorate}</option>
                {canMassBroadcast ? (
                  <option value="all_active_users">{AUDIENCE_LABELS.all_active_users}</option>
                ) : null}
              </select>

              {!canMassBroadcast ? (
                <p className="text-xs text-muted-foreground">
                  ملاحظة: البث العام لجميع المستخدمين مقتصر على المشرف العام (Super Admin) فقط.
                </p>
              ) : null}
            </div>

            {/* Conditional target input */}
            {audienceType === "single_user" ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="notif-user-id"
                  className="block text-sm font-medium text-foreground"
                >
                  معرّف المستخدم (UUID)
                </label>
                <Input
                  id="notif-user-id"
                  value={targetUserId}
                  onChange={(e) => {
                    setTargetUserId(e.target.value);
                    clearPreview();
                  }}
                  placeholder="مثال: 00000000-0000-0000-0000-000000000000"
                  dir="ltr"
                  className="font-mono text-left"
                />
              </div>
            ) : null}

            {audienceType === "governorate" ? (
              <div className="space-y-1.5">
                <label htmlFor="notif-gov" className="block text-sm font-medium text-foreground">
                  المحافظة المستهدفة
                </label>
                <select
                  id="notif-gov"
                  value={targetGovernorate}
                  onChange={(e) => {
                    setTargetGovernorate(e.target.value);
                    clearPreview();
                  }}
                  className="flex h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {EGYPT_GOVERNORATES.map((gov) => (
                    <option key={gov} value={gov}>
                      {gov}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {/* Audience preview trigger + result */}
            <div className="rounded-lg border border-border bg-surface-subtle p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>التحقق من حجم الجمهور (بدون كشف بيانات شخصية)</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={previewLoading}
                  onClick={handlePreviewAudience}
                >
                  {previewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>معاينة الجمهور</span>
                </Button>
              </div>

              {previewError ? (
                <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{previewError}</span>
                </p>
              ) : null}

              {preview ? (
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-md border border-border bg-surface p-2">
                    <p className="text-xs text-muted-foreground">المطابقون النشطون</p>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {preview.totalMatching}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface p-2">
                    <p className="text-xs text-muted-foreground">المؤهلون للاستلام</p>
                    <p className="mt-0.5 text-base font-bold text-primary">
                      {preview.eligibleCount}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface p-2">
                    <p className="text-xs text-muted-foreground">أوقفوا التنبيهات</p>
                    <p className="mt-0.5 text-base font-bold text-muted-foreground">
                      {preview.optedOutCount}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="notif-title" className="text-sm font-medium text-foreground">
                  عنوان الإشعار
                </label>
                <span className="text-xs text-muted-foreground">{title.length} / 120</span>
              </div>
              <Input
                id="notif-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="أدخل عنوانًا واضحًا ومختصرًا..."
                required
              />
            </div>

            {/* Body */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="notif-body" className="text-sm font-medium text-foreground">
                  نص الإشعار
                </label>
                <span className="text-xs text-muted-foreground">{body.length} / 240</span>
              </div>
              <textarea
                id="notif-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={240}
                rows={4}
                placeholder="اكتب نص الإشعار الإداري دون تضمين أي بيانات خاصة أو حساسة..."
                required
                className="flex w-full rounded-lg border border-input bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {sendError ? (
              <div
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{sendError}</span>
              </div>
            ) : null}

            {sendResult ? (
              <div
                className="flex items-start justify-between gap-3 rounded-lg border border-primary/30 bg-primary-soft p-3 text-sm text-foreground"
                role="status"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {sendResult.deduplicated
                        ? "تم منع التكرار — الحملة مسجلة مسبقًا"
                        : "تمت جدولة حملة الإشعارات بنجاح"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      عدد المستلمين المؤهلين: {sendResult.recipientsCount}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/notifications/${sendResult.campaignId}`}
                  className="shrink-0 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  عرض التفاصيل
                </Link>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="submit" disabled={sending}>
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>مراجعة وتأكيد الإرسال</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Live Preview & Security Notice */}
      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>معاينة الإشعار قبل الإرسال</span>
            </CardTitle>
            <CardDescription>
              الشكل التقريبي لظهور الإشعار داخل تطبيق بِدَال للمستخدمين المؤهلين.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-border bg-surface-subtle p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                    ب
                  </span>
                  <span className="text-xs font-semibold text-foreground">بِدَال • إشعار إداري</span>
                </div>
                <span className="text-xs text-muted-foreground">الآن</span>
              </div>
              <p className="mt-3 text-sm font-bold text-foreground">
                {title.trim() || "عنوان الإشعار سيظهر هنا"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {body.trim() || "نص الإشعار الإداري سيظهر هنا بمجرد كتابته أو اختيار قالب جاهز."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="default">{AUDIENCE_LABELS[audienceType]}</Badge>
              {preview ? (
                <Badge variant="neutral">المستلمون المؤهلون: {preview.eligibleCount}</Badge>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
              <span>ضوابط الأمان والخصوصية</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
            <p>
              • لا يتم إرسال الإشعار للمستخدمين الذين أوقفوا خيار الإشعارات الإدارية أو الحسابات
              الموقوفة.
            </p>
            <p>
              • يُطبَّق مفتاح منع التكرار (Idempotency Key) لمنع الإرسال المزدوج عند إعادة المحاولة.
            </p>
            <p>• الحد الأقصى للإرسال هو 10 حملات لكل مشرف خلال 15 دقيقة وبسقف 5000 مستلم للحملة.</p>
            <p>• تُسجَّل كل حملة تلقائيًا في سجل التدقيق (Audit Log) مع هوية المرسل والجمهور والعدد.</p>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="تأكيد إرسال الإشعار الإداري"
        description={confirmDescription}
        confirmLabel="تأكيد وجدولة الإرسال"
        cancelLabel="تراجع"
        variant={audienceType === "all_active_users" ? "destructive" : "default"}
        loading={sending}
        onConfirm={handleConfirmSend}
      />
    </div>
  );
}
