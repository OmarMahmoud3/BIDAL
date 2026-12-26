"use client";

import { Badge } from "@/components/ui/badge";
import { ADMIN_ROLE_LABELS, isAdminRole } from "@/features/auth";

import { DataTable, type DataTableColumn } from "./data-table";

export interface ModerationHistoryRow {
  id: string;
  actionLabel: string;
  actorRole: string;
  reason: string | null;
  createdAt: string;
}

interface ModerationHistoryTableProps {
  rows: ReadonlyArray<ModerationHistoryRow>;
  caption: string;
  reasonHeader?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ModerationHistoryTable({
  rows,
  caption,
  reasonHeader = "السبب",
  emptyTitle = "لا توجد قرارات إشراف سابقة",
  emptyDescription = "لم يتم اتخاذ أي إجراء إشرافي حتى الآن.",
}: ModerationHistoryTableProps) {
  const columns: ReadonlyArray<DataTableColumn<ModerationHistoryRow>> = [
    {
      key: "action",
      header: "القرار",
      render: (ev) => <span className="font-medium text-foreground">{ev.actionLabel}</span>,
    },
    {
      key: "role",
      header: "دور المشرف",
      render: (ev) => (
        <Badge variant="default">
          {isAdminRole(ev.actorRole) ? ADMIN_ROLE_LABELS[ev.actorRole] : ev.actorRole}
        </Badge>
      ),
    },
    {
      key: "reason",
      header: reasonHeader,
      render: (ev) => <span className="text-xs text-muted-foreground">{ev.reason ?? "—"}</span>,
    },
    {
      key: "createdAt",
      header: "التوقيت",
      render: (ev) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatDateTime(ev.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      getRowKey={(ev) => ev.id}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
    />
  );
}
