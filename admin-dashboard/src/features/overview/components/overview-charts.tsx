"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { EmptyState } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type {
  CategoryListingMetric,
  StatusDistributionMetric,
  UsersOverTimePoint,
} from "../types/overview.types";

interface OverviewChartsProps {
  usersOverTime: ReadonlyArray<UsersOverTimePoint>;
  listingsByCategory: ReadonlyArray<CategoryListingMetric>;
  listingsByStatus: ReadonlyArray<StatusDistributionMetric>;
  transactionsByStatus: ReadonlyArray<StatusDistributionMetric>;
}

export function OverviewCharts({
  usersOverTime,
  listingsByCategory,
  listingsByStatus,
  transactionsByStatus,
}: OverviewChartsProps) {
  return (
    <section aria-label="الرسوم البيانية والتحليلات" className="grid gap-4 lg:grid-cols-2">
      {/* 1. New Users Over Time */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">المستخدمون الجدد عبر الزمن</CardTitle>
          <CardDescription>توزيع التسجيلات اليومية ضمن النطاق الزمني المحدد.</CardDescription>
        </CardHeader>
        <CardContent>
          {usersOverTime.length === 0 ? (
            <EmptyState
              title="لا توجد تسجيلات في هذا النطاق"
              description="لم يتم تسجيل حسابات جديدة ضمن الفترة الزمنية المختارة."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={[...usersOverTime]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    formatter={(val) => [`${String(val)} مستخدم`, "التسجيلات"]}
                    labelFormatter={(label) => `التاريخ: ${String(label)}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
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

      {/* 2. Listings by Category */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">الإعلانات حسب التصنيف</CardTitle>
          <CardDescription>أعلى التصنيفات من حيث عدد الإعلانات المنشورة.</CardDescription>
        </CardHeader>
        <CardContent>
          {listingsByCategory.length === 0 ? (
            <EmptyState
              title="لا توجد إعلانات مصنّفة"
              description="لا توجد إعلانات ضمن النطاق الزمني الحالي لعرض توزيع التصنيفات."
            />
          ) : (
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...listingsByCategory]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="nameAr"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    formatter={(val) => [`${String(val)} إعلان`, "العدد"]}
                  />
                  <Bar
                    dataKey="count"
                    fill="var(--primary)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Listing Status Distribution */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">توزيع حالات الإعلانات</CardTitle>
          <CardDescription>توزيع الإعلانات وفق حالتها الحالية في قاعدة البيانات.</CardDescription>
        </CardHeader>
        <CardContent>
          {listingsByStatus.length === 0 ? (
            <EmptyState
              title="لا توجد إعلانات"
              description="لم تُسجّل إعلانات ضمن النطاق الزمني المحدد."
            />
          ) : (
            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...listingsByStatus]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="labelAr"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    formatter={(val) => [`${String(val)} إعلان`, "العدد"]}
                  />
                  <Bar dataKey="count" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Transaction Activity Distribution */}
      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">نشاط المعاملات حسب الحالة</CardTitle>
          <CardDescription>توزيع عمليات التبادل والبيع والإهداء الموثّقة.</CardDescription>
        </CardHeader>
        <CardContent>
          {transactionsByStatus.length === 0 ? (
            <EmptyState
              title="لا توجد معاملات"
              description="لم تُسجّل معاملات ضمن النطاق الزمني المحدد."
            />
          ) : (
            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...transactionsByStatus]}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="labelAr"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={{ stroke: "var(--border)" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    formatter={(val) => [`${String(val)} معاملة`, "العدد"]}
                  />
                  <Bar
                    dataKey="count"
                    fill="var(--secondary)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
