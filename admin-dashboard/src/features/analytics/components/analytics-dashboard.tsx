import { ArrowLeftRight, BookOpen, Clock, Flag, Info, ShieldCheck, Users } from "lucide-react";

import { StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AdvancedAnalyticsView } from "../types/analytics.types";
import { AnalyticsCharts } from "./analytics-charts";
import { AnalyticsToolbar } from "./analytics-toolbar";

export interface AnalyticsDashboardProps {
  data: AdvancedAnalyticsView;
}

function formatHours(value: number | null): string {
  if (value === null) return "—";
  return `${value} ساعة`;
}

export function AnalyticsDashboard({ data }: AnalyticsDashboardProps) {
  const { summary, moderationPerformance } = data;

  return (
    <div className="space-y-6">
      {/* Toolbar: Date Range & Safe CSV Export */}
      <AnalyticsToolbar data={data} />

      {/* Explicit Non-Payment Scope Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-foreground">ملاحظة منهجية:</strong> تطبيق بِدَال لا
          يعالج مدفوعات مالية أو شحنًا في الإصدار الحالي؛ لذا تمثل مؤشرات «البيع والتبادل والإهداء»
          و«المعاملات المكتملة» نشاط الإعلانات والتأكيد الثنائي بين الطلاب فقط وليس مبيعات مالية
          فعلية. جميع التقارير المصدّرة مجمّعة وخالية تمامًا من البيانات الشخصية (Zero PII).
        </p>
      </div>

      {/* Summary KPI Cards with Comparison Period */}
      <section
        aria-label="ملخص المؤشرات التحليلية"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          title="التسجيلات الجديدة"
          value={summary.newUsers.current}
          description={`إجمالي المستخدمين: ${summary.totalUsers}`}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: summary.newUsers.direction,
            label: summary.newUsers.labelAr,
          }}
        />
        <StatCard
          title="الإعلانات المنشأة"
          value={summary.newListings.current}
          description={`النشطة حاليًا: ${summary.activeListings}`}
          icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: summary.newListings.direction,
            label: summary.newListings.labelAr,
          }}
        />
        <StatCard
          title="معاملات مكتملة (تأكيد ثنائي)"
          value={summary.transactionsCompleted.current}
          description={`نسبة الإتمام في الفترة: ${summary.transactionCompletionRatePercent}%`}
          icon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: summary.transactionsCompleted.direction,
            label: summary.transactionsCompleted.labelAr,
          }}
        />
        <StatCard
          title="البلاغات الواردة"
          value={summary.reportsCreated.current}
          description={`المفتوحة حاليًا: ${summary.openReportsNow}`}
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
          trend={{
            direction: summary.reportsCreated.direction,
            label: summary.reportsCreated.labelAr,
          }}
        />
      </section>

      {/* Main Charts */}
      <AnalyticsCharts
        userGrowthSeries={data.userGrowthSeries}
        listingsTrendSeries={data.listingsTrendSeries}
        listingsByCategory={data.listingsByCategory}
        listingsByMode={data.listingsByMode}
        transactionsTrendSeries={data.transactionsTrendSeries}
        reportsTrendSeries={data.reportsTrendSeries}
      />

      {/* Moderation Performance & Breakdown Cards */}
      <section aria-label="أداء الإشراف وتفاصيل التوزيعات" className="grid gap-4 lg:grid-cols-3">
        {/* Moderation Performance */}
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>أداء الإشراف ومراجعة البلاغات</span>
            </CardTitle>
            <CardDescription>
              مؤشرات المراجعة المحسوبة من `reviewed_at - created_at` للبلاغات المراجعة ضمن الفترة.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">بلاغات تمت مراجعتها</span>
              <span className="font-bold text-foreground">
                {moderationPerformance.reviewedInRange}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">تم الحل / تم الإغلاق</span>
              <div className="flex items-center gap-1.5">
                <Badge variant="success">حل: {moderationPerformance.resolvedInRange}</Badge>
                <Badge variant="neutral">إغلاق: {moderationPerformance.dismissedInRange}</Badge>
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">بلاغات مفتوحة بانتظار المراجعة</span>
              <Badge variant={moderationPerformance.openBacklog > 0 ? "warning" : "success"}>
                {moderationPerformance.openBacklog}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>متوسط زمن المراجعة</span>
              </span>
              <span className="font-semibold text-foreground">
                {formatHours(moderationPerformance.avgResolutionHours)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">وسيط زمن المراجعة (Median)</span>
              <span className="font-semibold text-foreground">
                {formatHours(moderationPerformance.medianResolutionHours)}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Transactions by Type */}
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">تفصيل المعاملات حسب النوع</CardTitle>
            <CardDescription>تأكيدات البيع والتبادل والإهداء ضمن الفترة المختارة.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.transactionsByType.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد معاملات ضمن الفترة المختارة.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {data.transactionsByType.map((item) => (
                  <li key={item.type} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-medium text-foreground">{item.labelAr}</p>
                      <p className="text-xs text-muted-foreground">
                        مكتملة: {item.completedCount} من {item.totalCount}
                      </p>
                    </div>
                    <Badge variant="default">{item.completionRatePercent}%</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Reports by Reason */}
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">أسباب البلاغات الأكثر تكرارًا</CardTitle>
            <CardDescription>توزيع أسباب البلاغات الواردة ضمن الفترة المختارة.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.reportsByReason.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد بلاغات ضمن الفترة المختارة.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {data.reportsByReason.map((item) => (
                  <li key={item.key} className="flex items-center justify-between py-2.5">
                    <span className="font-medium text-foreground">{item.labelAr}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{item.sharePercent}%</span>
                      <Badge variant="neutral">{item.count}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
