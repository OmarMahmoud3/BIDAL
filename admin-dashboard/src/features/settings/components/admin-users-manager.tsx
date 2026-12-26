"use client";

import { AlertCircle, CheckCircle2, ShieldCheck, UserCog } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { DataTable, type DataTableColumn } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { ADMIN_ROLE_LABELS, ADMIN_ROLES, type AdminRole } from "@/features/auth";
import { manageAdminUserAction } from "@/features/auth/actions/admin-rbac.actions";

import type { AdminUserListItem, AdminUsersListResult } from "../types/settings.types";

export interface AdminUsersManagerProps {
  data: AdminUsersListResult;
  currentAdminId: string;
  canManage: boolean;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminUsersManager({ data, currentAdminId, canManage }: AdminUsersManagerProps) {
  const router = useRouter();

  const [targetUserId, setTargetUserId] = React.useState("");
  const [role, setRole] = React.useState<AdminRole>("moderator");
  const [isActive, setIsActive] = React.useState(true);
  const [reason, setReason] = React.useState("");

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  function selectAdminForEdit(item: AdminUserListItem) {
    setTargetUserId(item.userId);
    setRole(item.role);
    setIsActive(item.isActive);
    setReason("");
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (targetUserId.trim() === currentAdminId) {
      setErrorMsg("لا يُسمح للمشرف بتعديل دوره أو حالة تفعيله بنفسه.");
      return;
    }
    if (reason.trim().length < 5) {
      setErrorMsg("يرجى كتابة سبب واضح لا يقل عن 5 أحرف لتوثيقه في سجل التدقيق.");
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirmSave() {
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await manageAdminUserAction({
        targetUserId: targetUserId.trim(),
        role,
        isActive,
        reason: reason.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        setConfirmOpen(false);
        return;
      }

      setSuccessMsg(
        `تم تحديث صلاحية المشرف (${res.data.userId.slice(0, 8)}…) إلى ${ADMIN_ROLE_LABELS[res.data.role]} (${res.data.isActive ? "نشط" : "معطّل"}).`
      );
      setReason("");
      setConfirmOpen(false);
      router.refresh();
    } catch {
      setErrorMsg("حدث خطأ غير متوقع أثناء تحديث صلاحية المشرف.");
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  const columns: DataTableColumn<AdminUserListItem>[] = [
    {
      key: "admin",
      header: "المشرف",
      render: (row) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground">{row.fullName}</span>
            {row.userId === currentAdminId ? <Badge variant="default">حسابك</Badge> : null}
          </div>
          <p className="font-mono text-xs text-muted-foreground">{row.userId}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "الدور",
      render: (row) => (
        <Badge variant={row.role === "super_admin" ? "warning" : "neutral"}>
          {ADMIN_ROLE_LABELS[row.role]}
        </Badge>
      ),
    },
    {
      key: "status",
      header: "الحالة",
      render: (row) => (
        <Badge variant={row.isActive ? "success" : "destructive"}>
          {row.isActive ? "نشط" : "معطّل"}
        </Badge>
      ),
    },
    {
      key: "updatedAt",
      header: "آخر تحديث",
      render: (row) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(row.updatedAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "إدارة",
      render: (row) =>
        canManage ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={row.userId === currentAdminId}
            onClick={() => selectAdminForEdit(row)}
          >
            {row.userId === currentAdminId ? "محمي (حسابك)" : "تعديل"}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">قراءة فقط</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>قائمة المشرفين وإدارة الأدوار (RBAC)</span>
              </CardTitle>
              <CardDescription>
                تخضع جميع تغييرات الأدوار لقفل تزامن يمنع تعطيل أو خفض آخر مدير عام نشط، وتُسجَّل
                تلقائيًا في سجل التدقيق.
              </CardDescription>
            </div>
            <Badge variant="default">المديرون العامون النشطون: {data.activeSuperAdmins}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            rows={data.items}
            getRowKey={(row) => row.userId}
            emptyTitle="لا يوجد مشرفون مسجلون"
            emptyDescription="لم يتم العثور على حسابات إدارية."
          />
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCog className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>تعيين أو تعديل صلاحية مشرف</span>
            </CardTitle>
            <CardDescription>
              أدخل معرّف مستخدم مسجّل مسبقًا (UUID) لتعيين دوره أو تعديل حالته. لا يُسمح بتعديل حسابك
              الشخصي.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleFormSubmit} className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="rbac-user-id" className="text-sm font-medium text-foreground">
                  معرّف المستخدم (UUID)
                </label>
                <Input
                  id="rbac-user-id"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  placeholder="00000000-0000-0000-0000-000000000000"
                  dir="ltr"
                  className="font-mono text-left"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rbac-role" className="text-sm font-medium text-foreground">
                  الدور الإداري
                </label>
                <select
                  id="rbac-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as AdminRole)}
                  className="flex h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ADMIN_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ADMIN_ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rbac-status" className="text-sm font-medium text-foreground">
                  حالة الحساب الإداري
                </label>
                <select
                  id="rbac-status"
                  value={isActive ? "active" : "inactive"}
                  onChange={(e) => setIsActive(e.target.value === "active")}
                  className="flex h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="active">نشط (مفعّل)</option>
                  <option value="inactive">معطّل (موقوف)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rbac-reason" className="text-sm font-medium text-foreground">
                  سبب التعديل (إلزامي للتدقيق)
                </label>
                <Input
                  id="rbac-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: تعيين مشرف محتوى لفريق مراجعة الإعلانات"
                  minLength={5}
                  maxLength={300}
                  required
                />
              </div>

              {errorMsg ? (
                <div
                  className="md:col-span-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              ) : null}

              {successMsg ? (
                <div
                  className="md:col-span-2 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary-soft p-3 text-sm text-foreground"
                  role="status"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>{successMsg}</span>
                </div>
              ) : null}

              <div className="md:col-span-2 flex justify-end">
                <Button type="submit" disabled={submitting}>
                  حفظ التعديل بعد التأكيد
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="تأكيد تعديل صلاحية مشرف"
        description={`سيتم تعيين المستخدم (${targetUserId.trim()}) بدور "${ADMIN_ROLE_LABELS[role]}" وحالة "${isActive ? "نشط" : "معطّل"}". سيتم توثيق العملية في سجل التدقيق الإداري.`}
        confirmLabel="تأكيد التعديل"
        cancelLabel="إلغاء"
        variant={role === "super_admin" || !isActive ? "destructive" : "default"}
        loading={submitting}
        onConfirm={handleConfirmSave}
      />
    </div>
  );
}
