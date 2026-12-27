import { AlertTriangle, Bell, CheckCircle2, Clock, Eye, SkipForward, Users } from "lucide-react";
import Link from "next/link";

import { StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { getNotificationTemplate } from "../templates/notification-templates";
import type {
  NotificationAudienceType,
  NotificationCampaignDetail,
} from "../types/notification.types";
import { DeleteCampaignCard } from "./delete-campaign-card";

export interface CampaignDetailViewProps {
  campaign: NotificationCampaignDetail;
  canDelete?: boolean;
}

const AUDIENCE_LABEL: Record<NotificationAudienceType, string> = {
  single_user: "مستخدم محدد",
  governorate: "محافظة محددة",
  all_active_users: "جميع المستخدمين النشطين (بث عام)",
};

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function CampaignDetailView({ campaign, canDelete = false }: CampaignDetailViewProps) {
  const template = getNotificationTemplate(campaign.templateKey);

  return (
    <div className="space-y-6">
      {/* Delivery Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          title="إجمالي الإشعارات"
          value={campaign.delivery.total}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          description="المجدولة في الحملة"
        />
        <StatCard
          title="تم الإرسال"
          value={campaign.delivery.sent}
          icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          description="Push Sent"
        />
        <StatCard
          title="قيد الانتظار"
          value={campaign.delivery.pending}
          icon={<Clock className="h-4 w-4" aria-hidden="true" />}
          description="Pending"
        />
        <StatCard
          title="تم تخطيها"
          value={campaign.delivery.skipped}
          icon={<SkipForward className="h-4 w-4" aria-hidden="true" />}
          description="بدون Push Token"
        />
        <StatCard
          title="فشل الإرسال"
          value={campaign.delivery.failed}
          icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          description="Failed"
        />
        <StatCard
          title="تمت قراءتها"
          value={campaign.delivery.read}
          icon={<Eye className="h-4 w-4" aria-hidden="true" />}
          description="داخل التطبيق"
        />
      </div>

      {/* Campaign Content & Metadata */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>محتوى الإشعار الإداري</span>
            </CardTitle>
            <CardDescription>النص الذي تم حفظه وجدولته للمستلمين المؤهلين.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-2">
              <p className="text-base font-bold text-foreground">{campaign.title}</p>
              <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">
                {campaign.body}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">بيانات الحملة والتدقيق</CardTitle>
            <CardDescription>تفاصيل الاستهداف دون كشف بيانات شخصية حساسة.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">نوع الجمهور</span>
              <Badge variant={campaign.audienceType === "all_active_users" ? "warning" : "default"}>
                {AUDIENCE_LABEL[campaign.audienceType]}
              </Badge>
            </div>

            {campaign.targetGovernorate ? (
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <span className="text-muted-foreground">المحافظة</span>
                <span className="font-medium text-foreground">{campaign.targetGovernorate}</span>
              </div>
            ) : null}

            {campaign.targetUserId ? (
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <span className="text-muted-foreground">المستخدم المستهدف</span>
                <Link
                  href={`/users/${campaign.targetUserId}`}
                  className="font-mono text-xs text-primary hover:underline"
                >
                  {campaign.targetUserId}
                </Link>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">القالب المستخدم</span>
              <span className="font-medium text-foreground">
                {template ? template.labelAr : "رسالة مخصصة"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
              <span className="text-muted-foreground">دور المرسل</span>
              <Badge variant="neutral">{campaign.senderRole}</Badge>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">وقت الجدولة</span>
              <span className="text-xs text-foreground">{formatDateTime(campaign.createdAt)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Error Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">تقرير أخطاء التوصيل</CardTitle>
          <CardDescription>
            ملخص مجمّع لأكواد الأخطاء إن وُجدت أثناء محاولات إرسال Push Notifications.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {campaign.errorBreakdown.length === 0 ? (
            <p className="text-sm text-muted-foreground">لا توجد أخطاء توصيل مسجلة لهذه الحملة.</p>
          ) : (
            <ul className="divide-y divide-border">
              {campaign.errorBreakdown.map((item) => (
                <li
                  key={item.errorCode}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <code className="rounded bg-surface-subtle px-2 py-0.5 text-xs text-destructive">
                    {item.errorCode}
                  </code>
                  <Badge variant="destructive">{item.count} إشعار</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <DeleteCampaignCard
        campaignId={campaign.id}
        campaignTitle={campaign.title}
        totalNotifications={campaign.delivery.total}
        canDelete={canDelete}
      />

      <div>
        <Button asChild variant="outline">
          <Link href="/notifications">العودة إلى سجل الإشعارات</Link>
        </Button>
      </div>
    </div>
  );
}
