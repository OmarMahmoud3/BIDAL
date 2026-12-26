"use client";

import { ArrowLeft, Bell } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { DataTable, type DataTableColumn, Pagination } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import type {
  NotificationAudienceType,
  NotificationCampaignListItem,
  NotificationCampaignListResult,
} from "../types/notification.types";

export interface CampaignsHistoryTableProps {
  result: NotificationCampaignListResult;
}

const AUDIENCE_BADGE: Record<NotificationAudienceType, string> = {
  single_user: "مستخدم محدد",
  governorate: "محافظة",
  all_active_users: "بث عام",
};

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

export function CampaignsHistoryTable({ result }: CampaignsHistoryTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function handlePageChange(nextPage: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(nextPage));
    router.push(`${pathname}?${params.toString()}`);
  }

  const columns: DataTableColumn<NotificationCampaignListItem>[] = [
    {
      key: "title",
      header: "عنوان الحملة",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/notifications/${row.id}`}
            className="font-semibold text-foreground hover:text-primary hover:underline"
          >
            {row.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {row.audienceType === "governorate" && row.targetGovernorate
              ? `محافظة: ${row.targetGovernorate}`
              : row.audienceType === "single_user" && row.targetUserId
                ? `مستخدم: ${row.targetUserId.slice(0, 8)}…`
                : "جميع المستخدمين النشطين"}
          </p>
        </div>
      ),
    },
    {
      key: "audience",
      header: "الجمهور",
      render: (row) => (
        <Badge variant={row.audienceType === "all_active_users" ? "warning" : "neutral"}>
          {AUDIENCE_BADGE[row.audienceType]}
        </Badge>
      ),
    },
    {
      key: "recipients",
      header: "المستلمون",
      render: (row) => <span className="font-medium">{row.eligibleRecipientsCount}</span>,
    },
    {
      key: "delivery",
      header: "حالة التوصيل",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="success">تم: {row.sentCount}</Badge>
          <Badge variant="neutral">انتظار: {row.pendingCount}</Badge>
          {row.failedCount > 0 ? <Badge variant="destructive">فشل: {row.failedCount}</Badge> : null}
          {row.readCount > 0 ? <Badge variant="default">مقروء: {row.readCount}</Badge> : null}
        </div>
      ),
    },
    {
      key: "createdAt",
      header: "التاريخ",
      render: (row) => (
        <span className="text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "التفاصيل",
      render: (row) => (
        <Button asChild variant="ghost" size="sm">
          <Link href={`/notifications/${row.id}`}>
            <span>عرض</span>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>سجل حملات الإشعارات الإدارية</span>
        </CardTitle>
        <CardDescription>
          إجمالي الحملات المسجلة: {result.total} • يتم تحديث عدادات التوصيل والقراءة مباشرة من قاعدة
          البيانات.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <DataTable
          columns={columns}
          rows={result.items}
          getRowKey={(row) => row.id}
          emptyTitle="لا توجد حملات إشعارات بعد"
          emptyDescription="استخدم نموذج إنشاء الإشعار أعلاه لجدولة أول إشعار إداري."
        />
        <Pagination
          page={result.page}
          totalItems={result.total}
          pageSize={result.pageSize}
          onPageChange={handlePageChange}
        />
      </CardContent>
    </Card>
  );
}
