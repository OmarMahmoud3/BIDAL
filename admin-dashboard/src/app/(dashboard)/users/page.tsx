import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError } from "@/features/auth";
import { requirePermission } from "@/features/auth/services/authorization.service";
import { UsersTable } from "@/features/users";
import { listAdminUsers } from "@/features/users/services/users.service";

export const metadata: Metadata = {
  title: `إدارة المستخدمين | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface UsersPageProps {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    gov?: string | string[];
    page?: string | string[];
    pageSize?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function UsersPage({ searchParams }: UsersPageProps) {
  try {
    await requirePermission("users.read", { redirectOnFailure: true });
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى إدارة المستخدمين.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="إدارة المستخدمين"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "المستخدمون" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const pageRaw = single(params.page);
  const pageSizeRaw = single(params.pageSize);

  const result = await listAdminUsers({
    search: single(params.q),
    status: single(params.status),
    governorate: single(params.gov),
    page: pageRaw ? Number(pageRaw) : 1,
    pageSize: pageSizeRaw ? Number(pageSizeRaw) : 20,
  });

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="إدارة المستخدمين"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "المستخدمون" }]}
        />
        <ErrorState title="تعذر تحميل قائمة المستخدمين" description={result.message} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة المستخدمين"
        description="بحث وتصفية واستعراض حسابات الطلاب والملفات العامة مع حماية الخصوصية."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "المستخدمون" }]}
        actions={
          <Badge variant="default">{result.data.total.toLocaleString("ar-EG")} مستخدم</Badge>
        }
      />

      <UsersTable result={result.data} />
    </div>
  );
}
