import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError, hasPermission } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { ReportDetailView } from "@/features/reports";
import { getAdminReportDetail } from "@/features/reports/services/reports.service";

export const metadata: Metadata = {
  title: `تفاصيل البلاغ | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface ReportDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReportDetailPage({ params }: ReportDetailPageProps) {
  let canResolve = false;
  let canModerateListing = false;
  let canSuspendUser = false;

  try {
    const admin = await requirePermission("reports.read", { redirectOnFailure: true });
    canResolve = hasPermission(admin.permissions, "reports.resolve");
    canModerateListing = hasPermission(admin.permissions, "listings.moderate");
    canSuspendUser = hasPermission(admin.permissions, "users.suspend");
  } catch (err) {
    const message =
      err instanceof AuthorizationError ? err.message : "لا تملك صلاحية عرض تفاصيل البلاغات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل البلاغ"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "البلاغات", href: "/reports" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const { id } = await params;
  const result = await getAdminReportDetail(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل البلاغ"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "البلاغات", href: "/reports" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="تعذر تحميل تفاصيل البلاغ" description={result.message} />
      </div>
    );
  }

  if (!result.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل البلاغ"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "البلاغات", href: "/reports" },
            { label: "غير موجود" },
          ]}
        />
        <EmptyState
          title="لم يتم العثور على البلاغ"
          description="المعرّف المطلوب لا يطابق أي بلاغ مسجّل في قاعدة البيانات."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/reports">العودة إلى قائمة البلاغات</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <ReportDetailView
      report={result.data}
      canResolve={canResolve}
      canModerateListing={canModerateListing}
      canSuspendUser={canSuspendUser}
    />
  );
}
