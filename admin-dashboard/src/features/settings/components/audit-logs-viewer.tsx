"use client";

import { FileClock, ShieldAlert } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { DataTable, type DataTableColumn, Pagination } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AuditLogItem, AuditLogsListResult } from "../types/settings.types";

export interface AuditLogsViewerProps {
  result: AuditLogsListResult;
  activeAction: string;
  activeRole: string;
}

const ACTION_OPTIONS = [
  { value: "", label: "كل العمليات" },
  { value: "user.suspend", label: "إيقاف مستخدم" },
  { value: "user.unsuspend", label: "إعادة تفعيل مستخدم" },
  { value: "listing.reject", label: "رفض إعلان" },
  { value: "listing.archive", label: "أرشفة إعلان" },
  { value: "report.resolve", label: "حل بلاغ" },
  { value: "report.dismiss", label: "إغلاق بلاغ" },
  { value: "notification.admin_notice", label: "إرسال إشعار إداري" },
  { value: "admin.grant", label: "منح صلاحية مشرف" },
  { value: "admin.role_change", label: "تغيير دور مشرف" },
  { value: "admin.deactivate", label: "تعطيل مشرف" },
  { value: "setting.update", label: "تحديث إعداد إداري" },
] as const;

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AuditLogsViewer({ result, activeAction, activeRole }: AuditLogsViewerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    params.set("auditPage", "1");
    router.push(`${pathname}?${params.toString()}`);
  }

  function handlePageChange(nextPage: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("auditPage", String(nextPage));
    router.push(`${pathname}?${params.toString()}`);
  }

  const columns: DataTableColumn<AuditLogItem>[] = [
    {
      key: "action",
      header: "العملية",
      render: (row) => (
        <div className="space-y-0.5">
          <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs font-semibold text-foreground">
            {row.action}
          </code>
          <p className="text-xs text-muted-foreground">
            {row.entityType}
            {row.entityId ? ` • ${row.entityId.slice(0, 8)}…` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "actor",
      header: "المنفّذ",
      render: (row) => (
        <div className="space-y-0.5">
          <Badge variant="neutral">{row.actorRole}</Badge>
          {row.actorId ? (
            <p className="font-mono text-xs text-muted-foreground">{row.actorId.slice(0, 8)}…</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "outcome",
      header: "النتيجة",
      render: (row) => (
        <Badge
          variant={
            row.outcome === "success"
              ? "success"
              : row.outcome === "denied"
                ? "warning"
                : "destructive"
          }
        >
          {row.outcome === "success" ? "نجاح" : row.outcome === "denied" ? "مرفوض" : "فشل"}
        </Badge>
      ),
    },
    {
      key: "reason",
      header: "السبب / التفاصيل",
      render: (row) => <span className="text-xs text-foreground">{row.reason ?? "—"}</span>,
    },
    {
      key: "createdAt",
      header: "الوقت",
      render: (row) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</span>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileClock className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>سجل التدقيق الإداري (Append-Only)</span>
            </CardTitle>
            <CardDescription>
              سجلات التدقيق محمية ضد التعديل والحذف على مستوى قاعدة البيانات ولا تتضمن أي أسرار.
            </CardDescription>
          </div>
          <Badge variant="default" className="gap-1">
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            <span>غير قابل للتعديل أو الحذف</span>
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="تصفية حسب العملية"
            value={activeAction}
            onChange={(e) => updateParam("auditAction", e.target.value)}
            className="flex h-9 rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
          >
            {ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب دور المنفّذ"
            value={activeRole}
            onChange={(e) => updateParam("auditRole", e.target.value)}
            className="flex h-9 rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
          >
            <option value="">كل الأدوار</option>
            <option value="super_admin">super_admin</option>
            <option value="moderator">moderator</option>
            <option value="support">support</option>
            <option value="analyst">analyst</option>
          </select>
        </div>

        <DataTable
          columns={columns}
          rows={result.items}
          getRowKey={(row) => row.id}
          emptyTitle="لا توجد سجلات تدقيق مطابقة"
          emptyDescription="جرّب تغيير معايير التصفية أو مسح الفلاتر."
        />

        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          totalItems={result.total}
          onPageChange={handlePageChange}
        />
      </CardContent>
    </Card>
  );
}
