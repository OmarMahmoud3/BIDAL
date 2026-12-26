import { BookOpen, Calendar, Lock, User } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ModerationHistoryTable, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AdminReportDetail } from "../types/report.types";
import {
  getReportActionLabelAr,
  getReportPriorityMeta,
  getReportReasonLabelAr,
  getReportStatusMeta,
} from "../utils/report-helpers";
import { ReportModerationPanel } from "./report-moderation-panel";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

interface ReportDetailViewProps {
  report: AdminReportDetail;
  canResolve: boolean;
  canModerateListing: boolean;
  canSuspendUser: boolean;
}

export function ReportDetailView({
  report,
  canResolve,
  canModerateListing,
  canSuspendUser,
}: ReportDetailViewProps) {
  const statusMeta = getReportStatusMeta(report.status);
  const priorityMeta = getReportPriorityMeta(report.priority);
  const historyRows = report.moderationHistory.map((ev) => ({
    id: ev.id,
    actionLabel: getReportActionLabelAr(ev.action),
    actorRole: ev.actorRole,
    reason: ev.reason,
    createdAt: ev.createdAt,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`بلاغ: ${getReportReasonLabelAr(report.reason)}`}
        description="مراجعة البلاغ والكيانات المرتبطة وفق الحد الأدنى من البيانات وحماية خصوصية المحادثات."
        breadcrumbs={[
          { label: "بِدَال", href: "/" },
          { label: "البلاغات", href: "/reports" },
          { label: `${report.id.slice(0, 8)}…` },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={priorityMeta.variant}>أولوية: {priorityMeta.labelAr}</Badge>
            <StatusBadge status={statusMeta.badgeKey} label={statusMeta.labelAr} />
            <Button asChild variant="outline" size="sm">
              <Link href="/reports">العودة للقائمة</Link>
            </Button>
          </div>
        }
      />

      {report.targetConversationId ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-xs text-foreground"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="leading-relaxed">
            هذا البلاغ مرتبط بمحادثة (معرّف:{" "}
            <span className="font-mono" dir="ltr">
              {report.targetConversationId.slice(0, 8)}…
            </span>
            ). وفق سياسة الخصوصية المعتمدة، <strong>محتوى الرسائل الخاصة محجوب كليًا</strong> ولا
            يُعرض في لوحة التحكم.
          </p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">تفاصيل البلاغ</CardTitle>
            <CardDescription className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تاريخ البلاغ: {formatDateTime(report.createdAt)}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">وصف المبلّغ</p>
              <p className="mt-1 whitespace-pre-line leading-relaxed text-foreground">
                {report.details ?? "لم يُضف المبلّغ تفاصيل نصية إضافية."}
              </p>
            </div>

            {report.resolutionNote ? (
              <div className="rounded-xl border border-border bg-surface-subtle p-3">
                <p className="text-xs font-semibold text-foreground">
                  ملاحظة القرار {report.reviewedAt ? `(${formatDateTime(report.reviewedAt)})` : ""}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {report.resolutionNote}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">الكيانات المرتبطة (بالحد الأدنى)</CardTitle>
            <CardDescription>تُعرض المراجع الضرورية فقط دون بريد أو عناوين دقيقة.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {report.reporter ? (
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-xs text-muted-foreground">المبلّغ</p>
                  <p className="font-medium text-foreground">{report.reporter.fullName}</p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/users/${report.reporter.id}`}>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>الملف</span>
                  </Link>
                </Button>
              </div>
            ) : null}

            {report.targetUser ? (
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-xs text-muted-foreground">المستخدم المبلّغ عنه</p>
                  <p className="font-medium text-foreground">{report.targetUser.fullName}</p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/users/${report.targetUser.id}`}>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>عرض الحساب</span>
                  </Link>
                </Button>
              </div>
            ) : null}

            {report.targetListing ? (
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">الإعلان المبلّغ عنه</p>
                  <p className="truncate font-medium text-foreground">
                    {report.targetListing.title}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/listings/${report.targetListing.id}`}>
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>عرض الإعلان</span>
                  </Link>
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ReportModerationPanel
        report={report}
        canResolve={canResolve}
        canModerateListing={canModerateListing}
        canSuspendUser={canSuspendUser}
      />

      <section aria-label="سجل قرارات الإشراف على البلاغ" className="space-y-3">
        <h2 className="text-base font-bold text-foreground">سجل الإشراف على هذا البلاغ</h2>
        <ModerationHistoryTable
          caption="سجل قرارات الإشراف على البلاغ"
          rows={historyRows}
          reasonHeader="ملاحظة القرار"
          emptyTitle="لا توجد قرارات إشراف سابقة"
          emptyDescription="لم يتم تسجيل أي انتقال أو قرار على هذا البلاغ بعد."
        />
      </section>
    </div>
  );
}
