"use client";

import { Eye, ImageOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import {
  DataTable,
  FilterBar,
  Pagination,
  SearchInput,
  StatusBadge,
  type DataTableColumn,
} from "@/components/shared";
import { Button } from "@/components/ui/button";

import { useListingsFilters } from "../hooks/use-listings-filters";
import {
  LISTING_STATUSES,
  type AdminListingListItem,
  type PaginatedListingsResult,
} from "../types/listing.types";
import {
  formatListingPriceAr,
  getListingModeLabelAr,
  getListingStatusMeta,
} from "../utils/listing-helpers";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(date);
}

interface ListingsTableProps {
  result: PaginatedListingsResult;
}

export function ListingsTable({ result }: ListingsTableProps) {
  const {
    searchInput,
    setSearchInput,
    setCategory,
    setStatus,
    setPage,
    setPageSize,
    resetAll,
    activeFilterCount,
  } = useListingsFilters(result.filters);

  const columns: ReadonlyArray<DataTableColumn<AdminListingListItem>> = [
    {
      key: "listing",
      header: "الإعلان",
      render: (row) => (
        <div className="flex items-center gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-subtle">
            {row.primaryImageUrl ? (
              <Image
                src={row.primaryImageUrl}
                alt={row.title}
                fill
                unoptimized
                className="object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-muted-foreground">
                <ImageOff className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <Link
              href={`/listings/${row.id}`}
              className="block truncate font-semibold text-foreground transition-colors hover:text-primary"
            >
              {row.title}
            </Link>
            <p className="text-[11px] text-muted-foreground">
              {row.categoryNameAr} • {getListingModeLabelAr(row.listingMode)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "price",
      header: "السعر",
      render: (row) => (
        <span className="whitespace-nowrap text-xs font-semibold text-foreground">
          {formatListingPriceAr(row.listingMode, row.priceEgp)}
        </span>
      ),
    },
    {
      key: "seller",
      header: "البائع",
      render: (row) => (
        <Link
          href={`/users/${row.seller.id}`}
          className="text-xs font-medium text-foreground transition-colors hover:text-primary"
        >
          {row.seller.fullName}
        </Link>
      ),
    },
    {
      key: "status",
      header: "الحالة",
      render: (row) => {
        const meta = getListingStatusMeta(row.status);
        return <StatusBadge status={meta.badgeKey} label={meta.labelAr} />;
      },
    },
    {
      key: "reports",
      header: "البلاغات",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.reportsCount.toLocaleString("ar-EG")}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "تاريخ النشر",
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
          <Link href={`/listings/${row.id}`}>
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>عرض</span>
          </Link>
        </Button>
      ),
    },
  ];

  const categoryOptions = [
    { value: "all", label: "جميع التصنيفات" },
    ...result.categories.map((cat) => ({ value: cat.id, label: cat.nameAr })),
  ];

  const statusOptions = [
    { value: "all", label: "جميع الحالات" },
    ...LISTING_STATUSES.map((status) => ({
      value: status,
      label: getListingStatusMeta(status).labelAr,
    })),
  ];

  return (
    <div className="space-y-4">
      <FilterBar
        activeCount={activeFilterCount}
        onReset={resetAll}
        filters={[
          {
            id: "listings-category-filter",
            label: "تصفية حسب التصنيف",
            value: result.filters.categoryId || "all",
            onChange: setCategory,
            options: categoryOptions,
          },
          {
            id: "listings-status-filter",
            label: "تصفية حسب الحالة",
            value: result.filters.status,
            onChange: setStatus,
            options: statusOptions,
          },
        ]}
      >
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="ابحث بعنوان الإعلان أو المادة أو المعرّف..."
          ariaLabel="بحث في الإعلانات"
          className="lg:max-w-sm"
        />
      </FilterBar>

      <DataTable
        caption="قائمة إعلانات منصة بِدَال"
        columns={columns}
        rows={result.items}
        getRowKey={(row) => row.id}
        emptyTitle="لا توجد إعلانات مطابقة"
        emptyDescription="جرّب تعديل كلمة البحث أو إعادة تعيين فلاتر التصنيف والحالة."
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
