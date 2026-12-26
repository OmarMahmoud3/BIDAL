import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError, hasPermission } from "@/features/auth";
import { requireAnyPermission } from "@/features/auth/services/authorization.service";
import { SellerRatingsPanel, TransactionsTable } from "@/features/transactions";
import {
  listAdminSellerRatings,
  listAdminTransactions,
} from "@/features/transactions/services/transactions.service";

export const metadata: Metadata = {
  title: `المعاملات والتقييمات | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface TransactionsPageProps {
  searchParams: Promise<{
    status?: string | string[];
    type?: string | string[];
    q?: string | string[];
    page?: string | string[];
    pageSize?: string | string[];
    minRating?: string | string[];
    rPage?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function TransactionsPage({ searchParams }: TransactionsPageProps) {
  let canReadTransactions = false;
  let canReadRatings = false;

  try {
    const admin = await requireAnyPermission(["transactions.read", "ratings.read"], {
      redirectOnFailure: true,
    });
    canReadTransactions = hasPermission(admin.permissions, "transactions.read");
    canReadRatings = hasPermission(admin.permissions, "ratings.read");
  } catch (err) {
    const message =
      err instanceof AuthorizationError ? err.message : "لا تملك صلاحية عرض المعاملات والتقييمات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="المعاملات والتقييمات"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "المعاملات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const pageRaw = single(params.page);
  const pageSizeRaw = single(params.pageSize);
  const minRatingRaw = single(params.minRating);
  const rPageRaw = single(params.rPage);

  const [txResult, ratingsResult] = await Promise.all([
    canReadTransactions
      ? listAdminTransactions({
          status: single(params.status),
          type: single(params.type),
          search: single(params.q),
          page: pageRaw ? Number(pageRaw) : 1,
          pageSize: pageSizeRaw ? Number(pageSizeRaw) : 20,
        })
      : Promise.resolve(null),
    canReadRatings
      ? listAdminSellerRatings({
          minRating: minRatingRaw ? Number(minRatingRaw) : null,
          page: rPageRaw ? Number(rPageRaw) : 1,
          pageSize: 10,
        })
      : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="المعاملات والتقييمات"
        description="عرض للقراءة فقط لسجل التأكيد الثنائي بين الطلاب وتقييمات البائعين دون معالجة مدفوعات."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "المعاملات" }]}
        actions={<Badge variant="default">للقراءة فقط</Badge>}
      />

      {txResult ? (
        txResult.ok ? (
          <TransactionsTable result={txResult.data} />
        ) : (
          <ErrorState title="تعذر تحميل المعاملات" description={txResult.message} />
        )
      ) : null}

      {ratingsResult ? (
        ratingsResult.ok ? (
          <SellerRatingsPanel result={ratingsResult.data} />
        ) : (
          <ErrorState title="تعذر تحميل تقييمات البائعين" description={ratingsResult.message} />
        )
      ) : null}
    </div>
  );
}
