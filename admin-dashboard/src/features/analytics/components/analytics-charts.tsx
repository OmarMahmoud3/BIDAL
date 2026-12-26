"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { EmptyState } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type {
  CategoryDistributionPoint,
  DailySeriesChartPoint,
  LabeledDistributionPoint,
  TransactionTrendChartPoint,
  UserGrowthChartPoint,
} from "../types/analytics.types";

export interface AnalyticsChartsProps {
  userGrowthSeries: ReadonlyArray<UserGrowthChartPoint>;
  listingsTrendSeries: ReadonlyArray<DailySeriesChartPoint>;
  listingsByCategory: ReadonlyArray<CategoryDistributionPoint>;
  listingsByMode: ReadonlyArray<LabeledDistributionPoint>;
  transactionsTrendSeries: ReadonlyArray<TransactionTrendChartPoint>;
  reportsTrendSeries: ReadonlyArray<DailySeriesChartPoint>;
}

/**
 * Pure presentation charts — zero calculations inside components.
 * All aggregations happen in PostgreSQL and chart transformations in chart-transforms.ts.
 */
export function AnalyticsCharts({
  userGrowthSeries,
  listingsTrendSeries,
  listingsByCategory,
  listingsByMode,
  transactionsTrendSeries,
  reportsTrendSeries,
}: AnalyticsChartsProps) {
  return (
    <section aria-label="الرسوم البيانية للتحليلات المتقدمة" className="grid gap-4 lg:grid-cols-2">
      {/* 1. User Growth & Registrations */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">نمو المستخدمين والتسجيلات الجديدة</CardTitle>
          <CardDescription>
            منحنى النمو التراكمي والتسجيلات اليومية ضمن النطاق الزمني (UTC).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {userGrowthSeries.length === 0 ? (
            <EmptyState
              title="لا توجد تسجيلات في هذا النطاق"
              description="لم تُسجَّل حسابات جديدة خلال الفترة المختارة."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={[...userGrowthSeries]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="cumulativeUsers"
                    name="الإجمالي التراكمي"
                    stroke="var(--primary)"
                    fill="var(--primary-soft)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="newUsers"
                    name="تسجيلات يومية"
                    stroke="var(--success)"
                    fill="var(--success-soft)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Listing Creation Trends */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">اتجاه إنشاء الإعلانات</CardTitle>
          <CardDescription>عدد الإعلانات الجديدة المنشورة يوميًا خلال الفترة.</CardDescription>
        </CardHeader>
        <CardContent>
          {listingsTrendSeries.length === 0 ? (
            <EmptyState
              title="لا توجد إعلانات في هذا النطاق"
              description="لم تُنشأ إعلانات جديدة خلال الفترة المختارة."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={[...listingsTrendSeries]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="الإعلانات المنشأة"
                    stroke="var(--primary)"
                    fill="var(--primary-soft)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Listings Distribution by Category */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">توزيع الإعلانات حسب التصنيف</CardTitle>
          <CardDescription>أعلى التصنيفات نشاطًا ضمن الفترة المحددة.</CardDescription>
        </CardHeader>
        <CardContent>
          {listingsByCategory.length === 0 ? (
            <EmptyState
              title="لا توجد بيانات تصنيفات"
              description="لا توجد إعلانات مصنفة ضمن النطاق الزمني."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...listingsByCategory]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="nameAr"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="count"
                    name="عدد الإعلانات"
                    fill="var(--primary)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Sale, Exchange, and Giveaway Listing Mode Activity */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">نشاط أنماط الإعلانات (بيع / تبادل / إهداء)</CardTitle>
          <CardDescription>
            توزيع الإعلانات المنشأة حسب نوع العرض — يعكس نشاط الإعلانات فقط وليس مدفوعات مالية.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {listingsByMode.length === 0 ? (
            <EmptyState
              title="لا توجد بيانات أنماط إعلانات"
              description="لا توجد إعلانات ضمن النطاق الزمني المختار."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...listingsByMode]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="labelAr"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="count"
                    name="عدد الإعلانات"
                    fill="var(--success)"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5. Transaction Completion Trends */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">اتجاه إتمام المعاملات (التأكيد الثنائي)</CardTitle>
          <CardDescription>
            مقارنة المعاملات المنشأة بالمكتملة يوميًا عبر التأكيد الثنائي دون معالجة مدفوعات.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {transactionsTrendSeries.length === 0 ? (
            <EmptyState
              title="لا توجد معاملات في هذا النطاق"
              description="لم تُسجَّل معاملات ثنائية خلال الفترة المختارة."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...transactionsTrendSeries]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="created"
                    name="معاملات منشأة"
                    fill="var(--primary)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="completed"
                    name="معاملات مكتملة"
                    fill="var(--success)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 6. Report Frequency */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">تكرار البلاغات الواردة</CardTitle>
          <CardDescription>عدد البلاغات المسجلة يوميًا لمتابعة ضغط الإشراف.</CardDescription>
        </CardHeader>
        <CardContent>
          {reportsTrendSeries.length === 0 ? (
            <EmptyState
              title="لا توجد بلاغات في هذا النطاق"
              description="لم ترد أي بلاغات خلال الفترة الزمنية المختارة."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={[...reportsTrendSeries]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="البلاغات"
                    stroke="var(--warning)"
                    fill="var(--warning-soft)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
