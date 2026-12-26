import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState, ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError, hasPermission } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { UserDetailView } from "@/features/users";
import { getAdminUserDetail } from "@/features/users/services/users.service";

export const metadata: Metadata = {
  title: `تفاصيل المستخدم | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface UserDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function UserDetailPage({ params }: UserDetailPageProps) {
  let canSuspend = false;

  try {
    const admin = await requirePermission("users.read", { redirectOnFailure: true });
    canSuspend = hasPermission(admin.permissions, "users.suspend");
  } catch (err) {
    const message =
      err instanceof AuthorizationError ? err.message : "لا تملك صلاحية عرض تفاصيل المستخدمين.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المستخدم"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المستخدمون", href: "/users" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const { id } = await params;
  const result = await getAdminUserDetail(id);

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المستخدم"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المستخدمون", href: "/users" },
            { label: "تفاصيل" },
          ]}
        />
        <ErrorState title="تعذر تحميل بيانات المستخدم" description={result.message} />
      </div>
    );
  }

  if (!result.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="تفاصيل المستخدم"
          breadcrumbs={[
            { label: "بِدَال", href: "/" },
            { label: "المستخدمون", href: "/users" },
            { label: "غير موجود" },
          ]}
        />
        <EmptyState
          title="لم يتم العثور على المستخدم"
          description="المعرّف المطلوب لا يطابق أي ملف مستخدم مسجّل."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/users">العودة إلى قائمة المستخدمين</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <UserDetailView user={result.data} canSuspend={canSuspend} />;
}
