import { BookOpen, Calendar, Info, Star, User } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AdminTransactionDetail } from "../types/transaction.types";
import { getTransactionStatusMeta, getTransactionTypeLabelAr } from "../utils/transaction-helpers";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

interface TransactionDetailViewProps {
  transaction: AdminTransactionDetail;
}

export function TransactionDetailView({ transaction }: TransactionDetailViewProps) {
  const statusMeta = getTransactionStatusMeta(transaction.status);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`معاملة: ${getTransactionTypeLabelAr(transaction.transactionType)}`}
        description="عرض للقراءة فقط لتفاصيل التأكيد الثنائي والجدول الزمني والتقييم المرتبط."
        breadcrumbs={[
          { label: "بِدَال", href: "/" },
          { label: "المعاملات", href: "/transactions" },
          { label: `${transaction.id.slice(0, 8)}…` },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={statusMeta.badgeKey} label={statusMeta.labelAr} />
            <Button asChild variant="outline" size="sm">
              <Link href="/transactions">العودة للقائمة</Link>
            </Button>
          </div>
        }
      />

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary-soft/60 p-3.5 text-xs text-foreground"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="leading-relaxed">
          لا تعالج منصة بِدَال مدفوعات مالية أو استرداد أموال أو شحن في الإصدار الحالي. تعكس هذه
          المعاملة سجل التأكيد الثنائي بين البائع والمشتري فقط، مع حجب نصوص المحادثة الخاصة.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">الجدول الزمني للمعاملة</CardTitle>
            <CardDescription className="font-mono text-xs" dir="ltr">
              {transaction.id}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">تاريخ الإنشاء</span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                {formatDateTime(transaction.createdAt)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">تأكيد البائع</span>
              <span>{formatDateTime(transaction.sellerConfirmedAt)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">تأكيد المشتري</span>
              <span>{formatDateTime(transaction.buyerConfirmedAt)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">تاريخ الاكتمال</span>
              <span>{formatDateTime(transaction.completedAt)}</span>
            </div>
            {transaction.cancelledAt ? (
              <div className="flex items-center justify-between">
                <span className="text-destructive">تاريخ الإلغاء</span>
                <span className="text-destructive">{formatDateTime(transaction.cancelledAt)}</span>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader>
            <CardTitle className="text-base">الأطراف والإعلان المرتبط</CardTitle>
            <CardDescription>المراجع العامة المصرح بها فقط.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">الإعلان</p>
                <p className="truncate font-medium text-foreground">
                  {transaction.listing?.title ?? "الإعلان غير متاح"}
                </p>
              </div>
              {transaction.listing ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/listings/${transaction.listing.id}`}>
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>عرض</span>
                  </Link>
                </Button>
              ) : null}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-xs text-muted-foreground">البائع</p>
                <p className="font-medium text-foreground">
                  {transaction.seller?.fullName ?? "غير متاح"}
                </p>
              </div>
              {transaction.seller ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/users/${transaction.seller.id}`}>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>الملف</span>
                  </Link>
                </Button>
              ) : null}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-xs text-muted-foreground">المشتري</p>
                <p className="font-medium text-foreground">
                  {transaction.buyer?.fullName ?? "غير متاح"}
                </p>
              </div>
              {transaction.buyer ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/users/${transaction.buyer.id}`}>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>الملف</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">التقييم المرتبط بالمعاملة</CardTitle>
          <CardDescription>للقراءة فقط — لا يتم حذف أو إعادة كتابة التقييمات.</CardDescription>
        </CardHeader>
        <CardContent>
          {transaction.rating ? (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="success" className="gap-1">
                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>{transaction.rating.rating} / 5</span>
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(transaction.rating.createdAt)}
                </span>
              </div>
              <p className="leading-relaxed text-foreground">
                {transaction.rating.comment ?? "لم يُضف المشتري تعليقًا نصيًا."}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">لم يقم المشتري بتقييم هذه المعاملة بعد.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
