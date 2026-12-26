import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";
import { AuthorizationError, hasPermission } from "@/features/auth";
import { requireAnyPermission } from "@/features/auth/services/authorization.service";
import {
  AdminUsersManager,
  AuditLogsViewer,
  PermissionsMatrixCard,
  PlatformSettingsPanel,
} from "@/features/settings";
import {
  listAdminAuditLogs,
  listAdminSettings,
  listAdminUsers,
} from "@/features/settings/services/settings.service";

export const metadata: Metadata = {
  title: `الإعدادات والحوكمة وسجل التدقيق | ${SITE_CONFIG.dashboardTitleAr}`,
};

interface SettingsPageProps {
  searchParams: Promise<{
    auditAction?: string | string[];
    auditRole?: string | string[];
    auditPage?: string | string[];
  }>;
}

function single(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  let adminId = "";
  let canReadAdmins = false;
  let canManageAdmins = false;
  let canReadSettings = false;
  let canManageSettings = false;
  let canReadAudit = false;

  try {
    const admin = await requireAnyPermission(["admins.read", "settings.read", "audit_logs.read"], {
      redirectOnFailure: true,
    });
    adminId = admin.userId;
    canReadAdmins = hasPermission(admin.permissions, "admins.read");
    canManageAdmins = hasPermission(admin.permissions, "admins.manage");
    canReadSettings = hasPermission(admin.permissions, "settings.read");
    canManageSettings = hasPermission(admin.permissions, "settings.manage");
    canReadAudit = hasPermission(admin.permissions, "audit_logs.read");
  } catch (err) {
    const message =
      err instanceof AuthorizationError
        ? err.message
        : "لا تملك صلاحية الوصول إلى الإعدادات والحوكمة الإدارية.";
    return (
      <div className="space-y-6">
        <PageHeader
          title="الإعدادات والحوكمة"
          breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإعدادات" }]}
        />
        <ErrorState title="غير مصرح بالوصول (403)" description={message} />
      </div>
    );
  }

  const params = await searchParams;
  const auditAction = single(params.auditAction) ?? "";
  const auditRole = single(params.auditRole) ?? "";
  const auditPageRaw = single(params.auditPage);

  const [adminsResult, settingsResult, auditResult] = await Promise.all([
    canReadAdmins ? listAdminUsers() : Promise.resolve(null),
    canReadSettings ? listAdminSettings() : Promise.resolve(null),
    canReadAudit
      ? listAdminAuditLogs({
          action: auditAction || null,
          actorRole: auditRole || null,
          page: auditPageRaw ? Number(auditPageRaw) : 1,
          pageSize: 20,
        })
      : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="الإعدادات والحوكمة وسجل التدقيق"
        description="إدارة المشرفين ومصفوفة الصلاحيات (RBAC) وإعدادات المنصة ومراجعة سجل التدقيق غير القابل للتعديل."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "الإعدادات" }]}
        actions={<Badge variant="warning">Super Admin Governance</Badge>}
      />

      {adminsResult ? (
        adminsResult.ok ? (
          <AdminUsersManager
            data={adminsResult.data}
            currentAdminId={adminId}
            canManage={canManageAdmins}
          />
        ) : (
          <ErrorState title="تعذر تحميل قائمة المشرفين" description={adminsResult.message} />
        )
      ) : null}

      <PermissionsMatrixCard />

      {settingsResult ? (
        settingsResult.ok ? (
          <PlatformSettingsPanel settings={settingsResult.data} canManage={canManageSettings} />
        ) : (
          <ErrorState title="تعذر تحميل إعدادات المنصة" description={settingsResult.message} />
        )
      ) : null}

      {auditResult ? (
        auditResult.ok ? (
          <AuditLogsViewer
            result={auditResult.data}
            activeAction={auditAction}
            activeRole={auditRole}
          />
        ) : (
          <ErrorState title="تعذر تحميل سجل التدقيق" description={auditResult.message} />
        )
      ) : null}
    </div>
  );
}
