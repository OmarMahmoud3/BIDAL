import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AnalyticsDashboard } from "@/features/analytics";
import { getAdminAdvancedAnalytics } from "@/features/analytics/services/analytics.service";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";

export const metadata: Metadata = {
  title: `التحليلات والتقارير المتقدمة | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface AnalyticsPageProps {
  searchParams: Promise<{
    from?: string | string[];
    to?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function AnalyticsPage({ searchParams }: AnalyticsPageProps) {
  try {
    await requirePermission("analytics.read", { redirectOnFailure: true });
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى التحليلات المتقدمة.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="التحليلات والتقارير المتقدمة"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "التحليلات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const result = await getAdminAdvancedAnalytics({
    from: single(params.from),
    to: single(params.to),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="التحليلات والتقارير المتقدمة"
        description="تجميع خادمي مباشر لنمو المستخدمين والإعلانات والتأكيد الثنائي وأداء الإشراف مع تصدير CSV آمن."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "التحليلات" }]}
        actions={<Badge variant="default">UTC • تجميع خادمي</Badge>}
      />

      {result.ok ? (
        <AnalyticsDashboard data={result.data} />
      ) : (
        <ErrorState title="تعذر تحميل التحليلات المتقدمة" description={result.message} />
      )}
    </div>
  );
}
