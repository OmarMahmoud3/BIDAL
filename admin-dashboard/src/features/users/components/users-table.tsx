"use client";

import { Eye } from "lucide-react";
import Link from "next/link";

import {
  DataTable,
  FilterBar,
  Pagination,
  SearchInput,
  StatusBadge,
  type AdminStatusKey,
  type DataTableColumn,
} from "@/components/shared";
import { Button } from "@/components/ui/button";

import { useUsersFilters } from "../hooks/use-users-filters";
import type {
  AdminUserListItem,
  PaginatedUsersResult,
  UserAccountStatus,
} from "../types/user.types";

const GOVERNORATE_OPTIONS = [
  { value: "all", label: "جميع المحافظات" },
  { value: "القاهرة", label: "القاهرة" },
  { value: "الجيزة", label: "الجيزة" },
  { value: "الإسكندرية", label: "الإسكندرية" },
  { value: "الدقهلية", label: "الدقهلية" },
  { value: "الشرقية", label: "الشرقية" },
  { value: "القليوبية", label: "القليوبية" },
  { value: "الغربية", label: "الغربية" },
  { value: "المنوفية", label: "المنوفية" },
];

function mapStatusBadge(status: UserAccountStatus): { key: AdminStatusKey; label: string } {
  if (status === "banned") return { key: "rejected", label: "محظور" };
  if (status === "suspended") return { key: "suspended", label: "موقوف" };
  return { key: "active", label: "نشط" };
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(date);
}

interface UsersTableProps {
  result: PaginatedUsersResult;
}

export function UsersTable({ result }: UsersTableProps) {
  const {
    searchInput,
    setSearchInput,
    setStatus,
    setGovernorate,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  } = useUsersFilters(result.filters);

  const columns: ReadonlyArray<DataTableColumn<AdminUserListItem>> = [
    {
      key: "fullName",
      header: "المستخدم",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/users/${row.id}`}
            className="font-semibold text-foreground transition-colors hover:text-primary"
          >
            {row.fullName}
          </Link>
          <p className="text-[11px] text-muted-foreground" dir="ltr">
            {row.id.slice(0, 8)}…
          </p>
        </div>
      ),
    },
    {
      key: "location",
      header: "المحافظة / المنطقة",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {[row.governorate, row.city].filter(Boolean).join(" • ") || "غير محدد"}
        </span>
      ),
    },
    {
      key: "status",
      header: "حالة الحساب",
      render: (row) => {
        const mapped = mapStatusBadge(row.accountStatus);
        return <StatusBadge status={mapped.key} label={mapped.label} />;
      },
    },
    {
      key: "activity",
      header: "الإعلانات / البلاغات",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.listingsCount.toLocaleString("ar-EG")} إعلان •{" "}
          {row.reportsAgainstCount.toLocaleString("ar-EG")} بلاغ
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "تاريخ التسجيل",
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "التفاصيل",
      headerClassName: "w-24",
      render: (row) => (
        <Button asChild variant="outline" size="sm">
          <Link href={`/users/${row.id}`}>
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
            id: "users-status-filter",
            label: "تصفية حسب حالة الحساب",
            value: result.filters.status,
            onChange: setStatus,
            options: [
              { value: "all", label: "جميع الحالات" },
              { value: "active", label: "نشط" },
              { value: "suspended", label: "موقوف" },
              { value: "banned", label: "محظور" },
            ],
          },
          {
            id: "users-gov-filter",
            label: "تصفية حسب المحافظة",
            value: result.filters.governorate || "all",
            onChange: setGovernorate,
            options: GOVERNORATE_OPTIONS,
          },
        ]}
      >
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="ابحث بالاسم أو المحافظة أو معرّف المستخدم..."
          ariaLabel="بحث عن المستخدمين"
          className="lg:max-w-sm"
        />
      </FilterBar>

      <DataTable
        caption="قائمة مستخدمي منصة بِدَال"
        columns={columns}
        rows={result.items}
        getRowKey={(row) => row.id}
        emptyTitle="لا يوجد مستخدمون مطابقون"
        emptyDescription="جرّب تغيير كلمة البحث أو إعادة تعيين الفلاتر الحالية."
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
