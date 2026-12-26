import { ArrowLeftRight, Calendar, Flag, MapPin, Tag, User } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ModerationHistoryTable, StatCard, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AdminListingDetail } from "../types/listing.types";
import {
  formatListingPriceAr,
  getListingConditionLabelAr,
  getListingModeLabelAr,
  getListingModerationActionLabelAr,
  getListingStatusMeta,
} from "../utils/listing-helpers";
import { ListingImageGallery } from "./listing-image-gallery";
import { ListingModerationPanel } from "./listing-moderation-panel";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

interface ListingDetailViewProps {
  listing: AdminListingDetail;
  canModerate: boolean;
}

export function ListingDetailView({ listing, canModerate }: ListingDetailViewProps) {
  const statusMeta = getListingStatusMeta(listing.status);
  const historyRows = listing.moderationHistory.map((ev) => ({
    id: ev.id,
    actionLabel: getListingModerationActionLabelAr(ev.action),
    actorRole: ev.actorRole,
    reason: ev.reason,
    createdAt: ev.createdAt,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={listing.title}
        description="تفاصيل الإعلان ومعرض الصور وبيانات البائع المصرح بها وسجل قرارات الإشراف."
        breadcrumbs={[
          { label: "بِدَال", href: "/" },
          { label: "الإعلانات", href: "/listings" },
          { label: listing.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={statusMeta.badgeKey} label={statusMeta.labelAr} />
            <Button asChild variant="outline" size="sm">
              <Link href="/listings">العودة للقائمة</Link>
            </Button>
          </div>
        }
      />

      <section aria-label="ملخص الإعلان" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="السعر / النوع"
          value={formatListingPriceAr(listing.listingMode, listing.priceEgp)}
          description={getListingModeLabelAr(listing.listingMode)}
          icon={<Tag className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="التصنيف والحالة"
          value={listing.categoryNameAr}
          description={`حالة المنتج: ${getListingConditionLabelAr(listing.itemCondition)}`}
          icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="البلاغات المرتبطة"
          value={listing.reportsCount.toLocaleString("ar-EG")}
          description="إجمالي البلاغات على هذا الإعلان"
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="المعاملات المرتبطة"
          value={listing.transactionsCount.toLocaleString("ar-EG")}
          description="عمليات بيع أو تبادل مرتبطة"
          icon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ListingImageGallery title={listing.title} images={listing.images} />

        <div className="space-y-6">
          <Card className="shadow-xs">
            <CardHeader>
              <CardTitle className="text-base">تفاصيل المنتج</CardTitle>
              <CardDescription>تاريخ النشر: {formatDateTime(listing.createdAt)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="whitespace-pre-line leading-relaxed text-foreground">
                {listing.description}
              </p>

              <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">المحافظة والمنطقة</p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-foreground">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{[listing.governorate, listing.city].filter(Boolean).join(" • ")}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">المادة والصف الدراسي</p>
                  <p className="mt-0.5 text-foreground">
                    {[listing.subject, listing.gradeLevel].filter(Boolean).join(" • ") ||
                      "غير محدد"}
                  </p>
                </div>
                {listing.exchangePreferences ? (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">تفضيلات التبادل</p>
                    <p className="mt-0.5 text-foreground">{listing.exchangePreferences}</p>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {listing.seller ? (
            <Card className="shadow-xs">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">بيانات البائع المصرّح بها</CardTitle>
                  <CardDescription>البيانات العامة فقط دون بريد أو عنوان دقيق.</CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/users/${listing.seller.id}`}>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ملف البائع</span>
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">الاسم</p>
                  <p className="font-medium text-foreground">{listing.seller.fullName}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">المنطقة العامة</p>
                  <p className="text-foreground">
                    {[listing.seller.governorate, listing.seller.city]
                      .filter(Boolean)
                      .join(" • ") || "غير محدد"}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      {canModerate ? (
        <ListingModerationPanel
          listingId={listing.id}
          title={listing.title}
          currentStatus={listing.status}
          updatedAt={listing.updatedAt}
        />
      ) : (
        <Card className="border-border bg-surface-subtle/60">
          <CardContent className="p-4 text-xs text-muted-foreground">
            حسابك يملك صلاحية القراءة فقط (<span dir="ltr">listings.read</span>). قرارات الرفض
            والأرشفة والاستعادة تتطلب صلاحية <span dir="ltr">listings.moderate</span>.
          </CardContent>
        </Card>
      )}

      <section aria-label="سجل قرارات الإشراف على الإعلان" className="space-y-3">
        <h2 className="text-base font-bold text-foreground">سجل الإشراف على هذا الإعلان</h2>
        <ModerationHistoryTable
          caption="سجل قرارات الإشراف لهذا الإعلان"
          rows={historyRows}
          emptyTitle="لا توجد قرارات إشراف سابقة"
          emptyDescription="لم يتم اتخاذ أي إجراء إشرافي على هذا الإعلان حتى الآن."
        />
      </section>
    </div>
  );
}
