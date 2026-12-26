import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError, hasPermission } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { ListingDetailView } from "@/features/listings";
import { getAdminListingDetail } from "@/features/listings/services/listings.service";

export const metadata: Metadata = {
  title: `تفاصيل الإعلان | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface ListingDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  let canModerate = false;

  try {
    const admin = await requirePermission("listings.read", { redirectOnFailure: true });
    canModerate = hasPermission(admin.permissions, "listings.moderate");
  } catch (err) {
    const message =
      err instanceof AuthorizationError ? err.message : "لا تملك صلاحية عرض تفاصيل الإعلانات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل الإعلان"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "الإعلانات", href: "/listings" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const { id } = await params;
  const result = await getAdminListingDetail(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل الإعلان"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "الإعلانات", href: "/listings" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="تعذر تحميل تفاصيل الإعلان" description={result.message} />
      </div>
    );
  }

  if (!result.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل الإعلان"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "الإعلانات", href: "/listings" },
            { label: "غير موجود" },
          ]}
        />
        <EmptyState
          title="لم يتم العثور على الإعلان"
          description="المعرّف المطلوب لا يطابق أي إعلان مسجّل في قاعدة البيانات."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/listings">العودة إلى قائمة الإعلانات</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <ListingDetailView listing={result.data} canModerate={canModerate} />;
}
