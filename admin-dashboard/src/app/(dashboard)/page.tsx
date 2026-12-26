import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { OverviewDashboard } from "@/features/overview";
import { getOverviewAnalytics } from "@/features/overview/services/overview.service";

interface OverviewPageProps {
  searchParams: Promise<{
    from?: string | string[];
    to?: string | string[];
  }>;
}

function getSingleParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function OverviewPage({ searchParams }: OverviewPageProps) {
  await requirePermission("overview.read", { redirectOnFailure: true });

  const params = await searchParams;
  const result = await getOverviewAnalytics({
    from: getSingleParam(params.from),
    to: getSingleParam(params.to),
  });

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="نظرة عامة وتحليلات المنصة"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "نظرة عامة" }]}
        />
        <ErrorState title="تعذر تحميل إحصائيات النظرة العامة" description={result.message} />
      </div>
    );
  }

  return <OverviewDashboard data={result.data} />;
}
