import type { AdminStatusKey } from "@/components/shared";

import type { TransactionStatus, TransactionType } from "../types/transaction.types";

const TRANSACTION_STATUS_META: Record<
  TransactionStatus,
  { labelAr: string; badgeKey: AdminStatusKey }
> = {
  pending_buyer_confirmation: { labelAr: "بانتظار تأكيد المشتري", badgeKey: "pending" },
  completed: { labelAr: "مكتملة", badgeKey: "resolved" },
  cancelled: { labelAr: "ملغاة", badgeKey: "dismissed" },
};

const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  sale: "بيع",
  exchange: "تبادل",
  free: "إهداء مجاني",
};

export function getTransactionStatusMeta(status: TransactionStatus) {
  return TRANSACTION_STATUS_META[status];
}

export function getTransactionTypeLabelAr(type: TransactionType): string {
  return TRANSACTION_TYPE_LABELS[type];
}

export function computeAverageRating(ratings: ReadonlyArray<number>): number | null {
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((acc, r) => acc + r, 0);
  return Math.round((sum / ratings.length) * 10) / 10;
}

export function getMissingRecordFallback(
  value: string | null | undefined,
  fallback: string
): string {
  return value && value.trim().length > 0 ? value : fallback;
}
