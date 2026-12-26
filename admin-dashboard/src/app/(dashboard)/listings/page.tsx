import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { ListingsTable } from "@/features/listings";
import { listAdminListings } from "@/features/listings/services/listings.service";

export const metadata: Metadata = {
  title: `إدارة الإعلانات | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface ListingsPageProps {
  searchParams: Promise<{
    q?: string | string[];
    category?: string | string[];
    status?: string | string[];
    page?: string | string[];
    pageSize?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function ListingsPage({ searchParams }: ListingsPageProps) {
  try {
    await requirePermission("listings.read", { redirectOnFailure: true });
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى إدارة الإعلانات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="إدارة الإعلانات"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإعلانات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const pageRaw = single(params.page);
  const pageSizeRaw = single(params.pageSize);

  const result = await listAdminListings({
    search: single(params.q),
    categoryId: single(params.category),
    status: single(params.status),
    page: pageRaw ? Number(pageRaw) : 1,
    pageSize: pageSizeRaw ? Number(pageSizeRaw) : 20,
  });

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="إدارة الإعلانات"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإعلانات" }]}
        />
        <ErrorState title="تعذر تحميل قائمة الإعلانات" description={result.message} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة الإعلانات"
        description="بحث وتصفية ومراجعة جميع إعلانات المنصة وفق الحالات المعتمدة في قاعدة البيانات."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإعلانات" }]}
        actions={<Badge variant="default">{result.data.total.toLocaleString("ar-EG")} إعلان</Badge>}
      />

      <ListingsTable result={result.data} />
    </div>
  );
}
