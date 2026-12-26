"use client";

import { Eye, Star } from "lucide-react";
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

import { useTransactionsFilters } from "../hooks/use-transactions-filters";
import {
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  type AdminTransactionListItem,
  type PaginatedTransactionsResult,
} from "../types/transaction.types";
import {
  getMissingRecordFallback,
  getTransactionStatusMeta,
  getTransactionTypeLabelAr,
} from "../utils/transaction-helpers";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(date);
}

interface TransactionsTableProps {
  result: PaginatedTransactionsResult;
}

export function TransactionsTable({ result }: TransactionsTableProps) {
  const {
    searchInput,
    setSearchInput,
    setStatus,
    setType,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  } = useTransactionsFilters(result.filters);

  const columns: ReadonlyArray<DataTableColumn<AdminTransactionListItem>> = [
    {
      key: "listing",
      header: "الإعلان والنوع",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/transactions/${row.id}`}
            className="font-semibold text-foreground transition-colors hover:text-primary"
          >
            {getMissingRecordFallback(row.listingTitle, "إعلان غير متاح")}
          </Link>
          <p className="text-[11px] text-muted-foreground">
            {getTransactionTypeLabelAr(row.transactionType)} •{" "}
            <span dir="ltr">{row.id.slice(0, 8)}…</span>
          </p>
        </div>
      ),
    },
    {
      key: "parties",
      header: "البائع / المشتري",
      render: (row) => (
        <div className="space-y-0.5 text-xs">
          <p>
            <span className="text-muted-foreground">البائع: </span>
            <Link href={`/users/${row.sellerId}`} className="font-medium hover:text-primary">
              {getMissingRecordFallback(row.sellerName, "مستخدم غير متاح")}
            </Link>
          </p>
          <p>
            <span className="text-muted-foreground">المشتري: </span>
            <Link href={`/users/${row.buyerId}`} className="font-medium hover:text-primary">
              {getMissingRecordFallback(row.buyerName, "مستخدم غير متاح")}
            </Link>
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "حالة المعاملة",
      render: (row) => {
        const meta = getTransactionStatusMeta(row.status);
        return <StatusBadge status={meta.badgeKey} label={meta.labelAr} />;
      },
    },
    {
      key: "rating",
      header: "التقييم",
      render: (row) =>
        row.hasRating && row.ratingValue !== null ? (
          <Badge variant="success" className="gap-1">
            <Star className="h-3 w-3 fill-current" aria-hidden="true" />
            <span>{row.ratingValue} / 5</span>
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">لم يُقيّم</span>
        ),
    },
    {
      key: "createdAt",
      header: "التاريخ",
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
          <Link href={`/transactions/${row.id}`}>
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>عرض</span>
          </Link>
        </Button>
      ),
    },
  ];

  return (
    <section aria-label="جدول المعاملات" className="space-y-4">
      <FilterBar
        activeCount={activeFilterCount}
        onReset={resetAll}
        filters={[
          {
            id: "tx-status-filter",
            label: "تصفية حسب حالة المعاملة",
            value: result.filters.status,
            onChange: setStatus,
            options: [
              { value: "all", label: "جميع الحالات" },
              ...TRANSACTION_STATUSES.map((s) => ({
                value: s,
                label: getTransactionStatusMeta(s).labelAr,
              })),
            ],
          },
          {
            id: "tx-type-filter",
            label: "تصفية حسب نوع المعاملة",
            value: result.filters.type,
            onChange: setType,
            options: [
              { value: "all", label: "جميع الأنواع" },
              ...TRANSACTION_TYPES.map((t) => ({
                value: t,
                label: getTransactionTypeLabelAr(t),
              })),
            ],
          },
        ]}
      >
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="ابحث بعنوان الإعلان أو البائع أو المشتري أو معرّف المعاملة..."
          ariaLabel="بحث في المعاملات"
          className="lg:max-w-sm"
        />
      </FilterBar>

      <DataTable
        caption="قائمة معاملات منصة بِدَال (للقراءة فقط)"
        columns={columns}
        rows={result.items}
        getRowKey={(row) => row.id}
        emptyTitle="لا توجد معاملات مطابقة"
        emptyDescription="لم تُسجّل معاملات مطابقة لمعايير البحث أو الفلاتر الحالية."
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
    </section>
  );
}
