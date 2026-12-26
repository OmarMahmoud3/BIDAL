"use client";

import * as React from "react";

import { DataTable, Pagination, type DataTableColumn } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { ADMIN_ROLE_LABELS, isAdminRole } from "@/features/auth";

import type { RecentAdminActivityItem } from "../types/overview.types";

interface RecentActivityTableProps {
  items: ReadonlyArray<RecentAdminActivityItem>;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function RecentActivityTable({ items }: RecentActivityTableProps) {
  const [page, setPage] = React.useState(1);
  const pageSize = 5;

  const paged = React.useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page]);

  const columns: ReadonlyArray<DataTableColumn<RecentAdminActivityItem>> = [
    {
      key: "action",
      header: "العملية الإدارية",
      render: (row) => (
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">{row.actionLabelAr}</p>
          <p className="text-[11px] text-muted-foreground" dir="ltr">
            {row.action}
          </p>
        </div>
      ),
    },
    {
      key: "actorRole",
      header: "دور المنفّذ",
      render: (row) => (
        <Badge variant="default">
          {isAdminRole(row.actorRole) ? ADMIN_ROLE_LABELS[row.actorRole] : row.actorRole}
        </Badge>
      ),
    },
    {
      key: "reason",
      header: "السبب / الملاحظة",
      render: (row) => <span className="text-xs text-muted-foreground">{row.reason ?? "—"}</span>,
    },
    {
      key: "createdAt",
      header: "التوقيت",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <section aria-label="أحدث النشاط الإداري" className="space-y-3">
      <div className="space-y-0.5">
        <h2 className="text-base font-bold text-foreground">أحدث النشاط الإداري</h2>
        <p className="text-xs text-muted-foreground">
          آخر العمليات المسجّلة في سجل التدقيق غير القابل للتعديل (متاح لحاملي صلاحية{" "}
          <span dir="ltr">audit_logs.read</span>).
        </p>
      </div>

      <DataTable
        caption="أحدث عمليات سجل التدقيق الإداري"
        columns={columns}
        rows={paged}
        getRowKey={(row) => row.id}
        emptyTitle="لا يوجد نشاط إداري مسجّل بعد"
        emptyDescription="ستظهر هنا العمليات الإدارية الموثّقة بمجرد تنفيذها."
        footer={
          items.length > pageSize ? (
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={items.length}
              onPageChange={setPage}
            />
          ) : undefined
        }
      />
    </section>
  );
}
