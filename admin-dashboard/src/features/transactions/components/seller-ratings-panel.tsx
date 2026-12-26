"use client";

import { Award, Star, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import {
  DataTable,
  FilterBar,
  Pagination,
  StatCard,
  type DataTableColumn,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";

import type {
  AdminSellerRatingItem,
  PaginatedRatingsResult,
  SellerRatingSummaryItem,
} from "../types/transaction.types";
import { getMissingRecordFallback } from "../utils/transaction-helpers";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium" }).format(date);
}

interface SellerRatingsPanelProps {
  result: PaginatedRatingsResult;
}

export function SellerRatingsPanel({ result }: SellerRatingsPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const updateRatingParams = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "all") params.delete(k);
      else params.set(k, v);
    }
    const qs = params.toString();
    router.push(qs ? `/transactions?${qs}` : "/transactions");
  };

  const summaryColumns: ReadonlyArray<DataTableColumn<SellerRatingSummaryItem>> = [
    {
      key: "seller",
      header: "البائع",
      render: (row) => (
        <Link href={`/users/${row.sellerId}`} className="font-semibold hover:text-primary">
          {row.sellerName}
        </Link>
      ),
    },
    {
      key: "average",
      header: "متوسط التقييم",
      render: (row) => (
        <Badge variant="success" className="gap-1">
          <Star className="h-3 w-3 fill-current" aria-hidden="true" />
          <span>{row.averageRating} / 5</span>
        </Badge>
      ),
    },
    {
      key: "count",
      header: "عدد التقييمات",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.ratingsCount.toLocaleString("ar-EG")} تقييم
        </span>
      ),
    },
  ];

  const ratingColumns: ReadonlyArray<DataTableColumn<AdminSellerRatingItem>> = [
    {
      key: "seller",
      header: "البائع والمُقيّم",
      render: (row) => (
        <div className="space-y-0.5 text-xs">
          <p>
            <span className="text-muted-foreground">البائع: </span>
            <Link href={`/users/${row.sellerId}`} className="font-semibold hover:text-primary">
              {getMissingRecordFallback(row.sellerName, "مستخدم غير متاح")}
            </Link>
          </p>
          <p>
            <span className="text-muted-foreground">المُقيّم: </span>
            <Link href={`/users/${row.raterId}`} className="hover:text-primary">
              {getMissingRecordFallback(row.raterName, "مستخدم غير متاح")}
            </Link>
          </p>
        </div>
      ),
    },
    {
      key: "listing",
      header: "الإعلان / المعاملة",
      render: (row) => (
        <div className="space-y-0.5 text-xs">
          <Link href={`/listings/${row.listingId}`} className="font-medium hover:text-primary">
            {getMissingRecordFallback(row.listingTitle, "إعلان غير متاح")}
          </Link>
          <p className="text-[11px] text-muted-foreground">
            <Link href={`/transactions/${row.transactionId}`} className="hover:underline">
              معاملة <span dir="ltr">{row.transactionId.slice(0, 8)}…</span>
            </Link>
          </p>
        </div>
      ),
    },
    {
      key: "rating",
      header: "التقييم",
      render: (row) => (
        <Badge variant={row.rating >= 4 ? "success" : row.rating >= 3 ? "warning" : "destructive"}>
          {row.rating} / 5
        </Badge>
      ),
    },
    {
      key: "comment",
      header: "التعليق",
      render: (row) => (
        <span className="text-xs text-muted-foreground">{row.comment ?? "بدون تعليق"}</span>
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
  ];

  const minVal = result.filters.minRating ? String(result.filters.minRating) : "all";

  return (
    <section aria-label="تقييمات البائعين" className="space-y-4">
      <div className="space-y-0.5">
        <h2 className="text-lg font-bold text-foreground">تقييمات البائعين (للقراءة فقط)</h2>
        <p className="text-xs text-muted-foreground">
          التقييمات مرتبطة حصريًا بمعاملات مكتملة ولا يتم تعديلها أو حذفها من لوحة التحكم.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="إجمالي التقييمات"
          value={result.overall.totalRatings.toLocaleString("ar-EG")}
          icon={<Star className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="متوسط التقييم العام"
          value={
            result.overall.averageRating !== null
              ? `${result.overall.averageRating} / 5`
              : "لا يوجد"
          }
          icon={<Award className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="البائعون المقيّمون"
          value={result.overall.ratedSellersCount.toLocaleString("ar-EG")}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      {result.summaries.length > 0 ? (
        <DataTable
          caption="ملخص تقييمات البائعين"
          columns={summaryColumns}
          rows={result.summaries}
          getRowKey={(row) => row.sellerId}
        />
      ) : null}

      <FilterBar
        activeCount={result.filters.minRating ? 1 : 0}
        onReset={() => updateRatingParams({ minRating: null, rPage: "1" })}
        filters={[
          {
            id: "ratings-min-filter",
            label: "الحد الأدنى للتقييم",
            value: minVal,
            onChange: (val) => updateRatingParams({ minRating: val, rPage: "1" }),
            options: [
              { value: "all", label: "جميع التقييمات (1 - 5)" },
              { value: "5", label: "5 نجوم فقط" },
              { value: "4", label: "4 نجوم فأكثر" },
              { value: "3", label: "3 نجوم فأكثر" },
            ],
          },
        ]}
      />

      <DataTable
        caption="قائمة تقييمات البائعين"
        columns={ratingColumns}
        rows={result.items}
        getRowKey={(row) => row.id}
        emptyTitle="لا توجد تقييمات مسجّلة"
        emptyDescription="لم تُسجّل تقييمات مطابقة للفلتر المحدد."
        footer={
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            totalItems={result.total}
            onPageChange={(p) => updateRatingParams({ rPage: String(p) })}
          />
        }
      />
    </section>
  );
}
