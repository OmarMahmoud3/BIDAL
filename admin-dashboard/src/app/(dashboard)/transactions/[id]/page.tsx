import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { TransactionDetailView } from "@/features/transactions";
import { getAdminTransactionDetail } from "@/features/transactions/services/transactions.service";

export const metadata: Metadata = {
  title: `تفاصيل المعاملة | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface TransactionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function TransactionDetailPage({ params }: TransactionDetailPageProps) {
  try {
    await requirePermission("transactions.read", { redirectOnFailure: true });
  } catch (err) {
    const message =
      err instanceof AuthorizationError ? err.message : "لا تملك صلاحية عرض تفاصيل المعاملات.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المعاملة"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المعاملات", href: "/transactions" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const { id } = await params;
  const result = await getAdminTransactionDetail(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المعاملة"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المعاملات", href: "/transactions" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="تعذر تحميل تفاصيل المعاملة" description={result.message} />
      </div>
    );
  }

  if (!result.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المعاملة"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المعاملات", href: "/transactions" },
            { label: "غير موجودة" },
          ]}
        />
        <EmptyState
          title="لم يتم العثور على المعاملة"
          description="المعرّف المطلوب لا يطابق أي معاملة مسجّلة."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/transactions">العودة إلى قائمة المعاملات</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <TransactionDetailView transaction={result.data} />;
}
