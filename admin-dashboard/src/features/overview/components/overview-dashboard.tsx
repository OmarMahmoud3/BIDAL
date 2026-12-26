import { ArrowLeftRight, BookOpen, Flag, Users } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";

import type { OverviewAnalyticsData } from "../types/overview.types";
import { OverviewCharts } from "./overview-charts";
import { OverviewFilters } from "./overview-filters";
import { RecentActivityTable } from "./recent-activity-table";

interface OverviewDashboardProps {
  data: OverviewAnalyticsData;
}

export function OverviewDashboard({ data }: OverviewDashboardProps) {
  const { totals } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="نظرة عامة وتحليلات المنصة"
        description="مؤشرات حيّة ومجمّعة على الخادم من قاعدة بيانات بِدَال دون كشف أي بيانات شخصية حساسة."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "نظرة عامة" }]}
        actions={
          <Badge variant="success">
            {data.appliedRange.isFiltered ? "نطاق زمني مخصص" : "آخر 30 يومًا"}
          </Badge>
        }
      />

      <OverviewFilters
        initialFrom={data.appliedRange.fromDate}
        initialTo={data.appliedRange.toDate}
      />

      <section aria-label="المؤشرات الرئيسية" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="إجمالي المستخدمين"
          value={totals.totalUsers.toLocaleString("ar-EG")}
          description={`مستخدمون جدد في النطاق: ${totals.newUsersInRange.toLocaleString("ar-EG")}`}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: totals.newUsersInRange > 0 ? "up" : "neutral",
            label: `+${totals.newUsersInRange.toLocaleString("ar-EG")} جديد`,
          }}
        />

        <StatCard
          title="الإعلانات النشطة"
          value={totals.activeListings.toLocaleString("ar-EG")}
          description={`من إجمالي ${totals.totalListings.toLocaleString("ar-EG")} إعلان (${data.activeListingRatePercent}% نشط)`}
          icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: totals.activeListings > 0 ? "up" : "neutral",
            label: `${totals.listingsInRange.toLocaleString("ar-EG")} في النطاق`,
          }}
        />

        <StatCard
          title="البلاغات بانتظار المراجعة"
          value={totals.openReports.toLocaleString("ar-EG")}
          description={`من إجمالي ${totals.totalReports.toLocaleString("ar-EG")} بلاغ مسجّل`}
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: totals.openReports > 0 ? "down" : "up",
            label: totals.openReports > 0 ? "تتطلب متابعة" : "لا توجد معلّقة",
          }}
        />

        <StatCard
          title="نشاط المعاملات"
          value={totals.totalTransactions.toLocaleString("ar-EG")}
          description={`مكتملة: ${totals.completedTransactions.toLocaleString("ar-EG")} • معلّقة: ${totals.pendingTransactions.toLocaleString("ar-EG")}`}
          icon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: totals.completedTransactions > 0 ? "up" : "neutral",
            label: `${data.transactionCompletionRatePercent}% مكتمل`,
          }}
        />
      </section>

      <OverviewCharts
        usersOverTime={data.usersOverTime}
        listingsByCategory={data.listingsByCategory}
        listingsByStatus={data.listingsByStatus}
        transactionsByStatus={data.transactionsByStatus}
      />

      {data.canReadAudit ? <RecentActivityTable items={data.recentAdminActivity} /> : null}
    </div>
  );
}
