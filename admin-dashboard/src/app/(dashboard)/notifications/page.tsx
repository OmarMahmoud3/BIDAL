import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { CampaignsHistoryTable, NotificationComposer } from "@/features/notifications";
import { listAdminNotificationCampaigns } from "@/features/notifications/services/notifications.service";

export const metadata: Metadata = {
  title: `الإشعارات الإدارية | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface NotificationsPageProps {
  searchParams: Promise<{
    page?: string | string[];
    pageSize?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function NotificationsPage({ searchParams }: NotificationsPageProps) {
  let canMassBroadcast = false;

  try {
    const admin = await requirePermission("notifications.send", {
      redirectOnFailure: true,
    });
    canMassBroadcast = admin.role === "super_admin";
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى إدارة الإشعارات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="الإشعارات الإدارية"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإشعارات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const pageRaw = single(params.page);
  const pageSizeRaw = single(params.pageSize);

  const historyResult = await listAdminNotificationCampaigns({
    page: pageRaw ? Number(pageRaw) : 1,
    pageSize: pageSizeRaw ? Number(pageSizeRaw) : 20,
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="الإشعارات الإدارية"
        description="إنشاء وجدولة الإشعارات الإدارية للجمهور المستهدف مع التحقق من التفضيلات ومنع التكرار وسجل تدقيق كامل."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإشعارات" }]}
        actions={
          <Badge variant={canMassBroadcast ? "warning" : "default"}>
            {canMassBroadcast ? "صلاحية البث العام مفعّلة" : "إرسال مستهدف فقط"}
          </Badge>
        }
      />

      <NotificationComposer canMassBroadcast={canMassBroadcast} />

      {historyResult.ok ? (
        <CampaignsHistoryTable result={historyResult.data} />
      ) : (
        <ErrorState title="تعذر تحميل سجل الحملات" description={historyResult.message} />
      )}
    </div>
  );
}
