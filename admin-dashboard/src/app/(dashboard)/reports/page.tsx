import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { ReportsTable } from "@/features/reports";
import { listAdminReports } from "@/features/reports/services/reports.service";

export const metadata: Metadata = {
  title: `البلاغات والإشراف | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface ReportsPageProps {
  searchParams: Promise<{
    status?: string | string[];
    reason?: string | string[];
    priority?: string | string[];
    q?: string | string[];
    page?: string | string[];
    pageSize?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  try {
    await requirePermission("reports.read", { redirectOnFailure: true });
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى البلاغات والإشراف.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="البلاغات والإشراف"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "البلاغات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const pageRaw = single(params.page);
  const pageSizeRaw = single(params.pageSize);

  const result = await listAdminReports({
    status: single(params.status),
    reason: single(params.reason),
    priority: single(params.priority),
    search: single(params.q),
    page: pageRaw ? Number(pageRaw) : 1,
    pageSize: pageSizeRaw ? Number(pageSizeRaw) : 20,
  });

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="البلاغات والإشراف"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "البلاغات" }]}
        />
        <ErrorState title="تعذر تحميل قائمة البلاغات" description={result.message} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="البلاغات والإشراف"
        description="فرز ومراجعة البلاغات وفق الأولوية وآلة الحالات المعتمدة مع حجب الرسائل الخاصة."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "البلاغات" }]}
        actions={<Badge variant="default">{result.data.total.toLocaleString("ar-EG")} بلاغ</Badge>}
      />

      <ReportsTable result={result.data} />
    </div>
  );
}
