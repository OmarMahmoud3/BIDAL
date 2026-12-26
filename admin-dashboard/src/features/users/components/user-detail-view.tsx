import { ArrowLeftRight, BookOpen, Calendar, Flag, MapPin, Star } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { StatCard, StatusBadge, type AdminStatusKey } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type { AdminUserDetail, UserAccountStatus } from "../types/user.types";
import { UserModerationPanel } from "./user-moderation-panel";

function mapStatusBadge(status: UserAccountStatus): { key: AdminStatusKey; label: string } {
  if (status === "banned") return { key: "rejected", label: "محظور" };
  if (status === "suspended") return { key: "suspended", label: "موقوف" };
  return { key: "active", label: "نشط" };
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

interface UserDetailViewProps {
  user: AdminUserDetail;
  canSuspend: boolean;
}

export function UserDetailView({ user, canSuspend }: UserDetailViewProps) {
  const badge = mapStatusBadge(user.accountStatus);

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.fullName}
        description="ملخص الملف العام والنشاط الإداري — دون كشف أي بيانات شخصية حساسة أو محادثات خاصة."
        breadcrumbs={[
          { label: "بِدَال", href: "/" },
          { label: "المستخدمون", href: "/users" },
          { label: user.fullName },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={badge.key} label={badge.label} />
            <Button asChild variant="outline" size="sm">
              <Link href="/users">العودة للقائمة</Link>
            </Button>
          </div>
        }
      />

      <section aria-label="ملخص نشاط المستخدم" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="الإعلانات"
          value={user.activity.totalListings.toLocaleString("ar-EG")}
          description={`نشطة حاليًا: ${user.activity.activeListings.toLocaleString("ar-EG")}`}
          icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="المعاملات المكتملة"
          value={user.activity.completedTransactions.toLocaleString("ar-EG")}
          description="عمليات تبادل وبيع وإهداء موثّقة"
          icon={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="تقييم البائع"
          value={
            user.activity.averageRating !== null ? `${user.activity.averageRating} / 5` : "لا يوجد"
          }
          description={`عدد التقييمات: ${user.activity.ratingsCount.toLocaleString("ar-EG")}`}
          icon={<Star className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="البلاغات"
          value={user.activity.reportsAgainstCount.toLocaleString("ar-EG")}
          description={`بلاغات قدّمها المستخدم: ${user.activity.reportsFiledCount.toLocaleString("ar-EG")}`}
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      <Card className="shadow-xs">
        <CardHeader>
          <CardTitle className="text-base">بيانات الملف العام</CardTitle>
          <CardDescription>
            تُعرض المعلومات العامة اللازمة للإشراف فقط (يُستبعد البريد الإلكتروني واسم المدرسة
            والعناوين الدقيقة والمحادثات الخاصة).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">معرّف المستخدم</p>
            <p className="font-mono text-xs text-foreground" dir="ltr">
              {user.id}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">تاريخ التسجيل</p>
            <p className="inline-flex items-center gap-1.5 text-foreground">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span>{formatDateTime(user.createdAt)}</span>
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">المحافظة والمنطقة العامة</p>
            <p className="inline-flex items-center gap-1.5 text-foreground">
              <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span>{[user.governorate, user.city].filter(Boolean).join(" • ") || "غير محدد"}</span>
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">المرحلة والصف الدراسي</p>
            <p className="text-foreground">
              {[user.educationStage, user.gradeLevel].filter(Boolean).join(" • ") || "غير محدد"}
            </p>
          </div>
          {user.bio ? (
            <div className="space-y-1 sm:col-span-2">
              <p className="text-xs text-muted-foreground">النبذة التعريفية</p>
              <p className="leading-relaxed text-foreground">{user.bio}</p>
            </div>
          ) : null}
          {user.accountStatus !== "active" ? (
            <div className="space-y-1 rounded-xl border border-destructive/30 bg-destructive-soft p-3 sm:col-span-2">
              <p className="text-xs font-semibold text-destructive">
                تفاصيل الإيقاف / الحظر{" "}
                {user.suspendedAt ? `(${formatDateTime(user.suspendedAt)})` : ""}
              </p>
              <p className="text-sm text-destructive">{user.suspensionReason ?? "—"}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {canSuspend ? (
        <UserModerationPanel
          userId={user.id}
          fullName={user.fullName}
          currentStatus={user.accountStatus}
          isActiveAdmin={user.isActiveAdmin}
        />
      ) : (
        <Card className="border-border bg-surface-subtle/60">
          <CardContent className="p-4 text-xs text-muted-foreground">
            حسابك يملك صلاحية القراءة فقط (<span dir="ltr">users.read</span>). إجراءات الإيقاف
            والحظر والاستعادة تتطلب صلاحية <span dir="ltr">users.suspend</span>.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
