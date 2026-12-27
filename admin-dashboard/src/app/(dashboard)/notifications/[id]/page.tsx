import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { CampaignDetailView } from "@/features/notifications";
import { getAdminNotificationCampaignDetail } from "@/features/notifications/services/notifications.service";

export const metadata: Metadata = {
  title: `تفاصيل حملة الإشعارات | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface NotificationDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function NotificationDetailPage({ params }: NotificationDetailPageProps) {
  let actorRole: string = "";
  try {
    const admin = await requirePermission("notifications.send", { redirectOnFailure: true });
    actorRole = admin.role;
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية عرض تفاصيل حملات الإشعارات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل حملة الإشعارات"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "الإشعارات", href: "/notifications" },
            { label: "التفاصيل" },
          ]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const { id } = await params;
  const result = await getAdminNotificationCampaignDetail(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل حملة الإشعارات"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "الإشعارات", href: "/notifications" },
            { label: "التفاصيل" },
          ]}
        />
        <ErrorState title="تعذر تحميل تفاصيل الحملة" description={result.message} />
      </div>
    );
  }

  if (!result.data) {
    notFound();
  }

  const canDelete =
    result.data.audienceType !== "all_active_users" || actorRole === "super_admin";

  return (
    <div className="space-y-6">
      <PageHeader
        title={result.data.title}
        description="تقرير التوصيل والأخطاء لحملة الإشعارات الإدارية."
        breadcrumbs={[
          { label: "بِدَال", href: "/" },
          { label: "الإشعارات", href: "/notifications" },
          { label: "تفاصيل الحملة" },
        ]}
      />
      <CampaignDetailView campaign={result.data} canDelete={canDelete} />
    </div>
  );
}
