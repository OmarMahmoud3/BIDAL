"use client";

import { Eye } from "lucide-react";
import Link from "next/link";

import {
  DataTable,
  FilterBar,
  Pagination,
  SearchInput,
  StatusBadge,
  type DataTableColumn,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { useReportsFilters } from "../hooks/use-reports-filters";
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  type AdminReportListItem,
  type PaginatedReportsResult,
} from "../types/report.types";
import {
  getReportPriorityMeta,
  getReportReasonLabelAr,
  getReportStatusMeta,
  getReportTargetTypeLabelAr,
} from "../utils/report-helpers";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(date);
}

interface ReportsTableProps {
  result: PaginatedReportsResult;
}

export function ReportsTable({ result }: ReportsTableProps) {
  const {
    searchInput,
    setSearchInput,
    setStatus,
    setReason,
    setPriority,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  } = useReportsFilters(result.filters);

  const columns: ReadonlyArray<DataTableColumn<AdminReportListItem>> = [
    {
      key: "reason",
      header: "فئة البلاغ والهدف",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/reports/${row.id}`}
            className="font-semibold text-foreground transition-colors hover:text-primary"
          >
            {getReportReasonLabelAr(row.reason)}
          </Link>
          <p className="text-[11px] text-muted-foreground">
            {getReportTargetTypeLabelAr(row.targetType)}
            {row.targetListingTitle ? `: ${row.targetListingTitle}` : ""}
            {row.targetUserName ? `: ${row.targetUserName}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "priority",
      header: "الأولوية",
      render: (row) => {
        const meta = getReportPriorityMeta(row.priority);
        return <Badge variant={meta.variant}>{meta.labelAr}</Badge>;
      },
    },
    {
      key: "status",
      header: "الحالة",
      render: (row) => {
        const meta = getReportStatusMeta(row.status);
        return <StatusBadge status={meta.badgeKey} label={meta.labelAr} />;
      },
    },
    {
      key: "reporter",
      header: "المبلّغ",
      render: (row) => (
        <Link
          href={`/users/${row.reporterId}`}
          className="text-xs font-medium text-foreground transition-colors hover:text-primary"
        >
          {row.reporterName}
        </Link>
      ),
    },
    {
      key: "createdAt",
      header: "تاريخ البلاغ",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "مراجعة",
      headerClassName: "w-24",
      render: (row) => (
        <Button asChild variant="outline" size="sm">
          <Link href={`/reports/${row.id}`}>
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>عرض</span>
          </Link>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <FilterBar
        activeCount={activeFilterCount}
        onReset={resetAll}
        filters={[
          {
            id: "reports-status-filter",
            label: "تصفية حسب الحالة",
            value: result.filters.status,
            onChange: setStatus,
            options: [
              { value: "all", label: "جميع الحالات" },
              ...REPORT_STATUSES.map((s) => ({
                value: s,
                label: getReportStatusMeta(s).labelAr,
              })),
            ],
          },
          {
            id: "reports-reason-filter",
            label: "تصفية حسب الفئة",
            value: result.filters.reason,
            onChange: setReason,
            options: [
              { value: "all", label: "جميع الفئات" },
              ...REPORT_REASONS.map((r) => ({
                value: r,
                label: getReportReasonLabelAr(r),
              })),
            ],
          },
          {
            id: "reports-priority-filter",
            label: "تصفية حسب الأولوية",
            value: result.filters.priority,
            onChange: setPriority,
            options: [
              { value: "all", label: "جميع الأولويات" },
              ...REPORT_PRIORITIES.map((p) => ({
                value: p,
                label: getReportPriorityMeta(p).labelAr,
              })),
            ],
          },
        ]}
      >
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="ابحث بالوصف أو اسم المبلّغ أو الإعلان أو معرّف البلاغ..."
          ariaLabel="بحث في البلاغات"
          className="lg:max-w-sm"
        />
      </FilterBar>

      <DataTable
        caption="قائمة بلاغات منصة بِدَال"
        columns={columns}
        rows={result.items}
        getRowKey={(row) => row.id}
        emptyTitle="لا توجد بلاغات مطابقة"
        emptyDescription="جرّب تعديل كلمة البحث أو إعادة تعيين الفلاتر الحالية."
        emptyAction={
          activeFilterCount > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={resetAll}>
              إعادة تعيين الفلاتر
            </Button>
          ) : undefined
        }
        footer={
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            totalItems={result.total}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        }
      />
    </div>
  );
}
