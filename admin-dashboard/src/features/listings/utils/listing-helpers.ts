import type { AdminStatusKey } from "@/components/shared";

import type { ListingStatus } from "../types/listing.types";

const LISTING_STATUS_META: Record<ListingStatus, { labelAr: string; badgeKey: AdminStatusKey }> = {
  draft: { labelAr: "مسودة", badgeKey: "paused" },
  active: { labelAr: "نشط", badgeKey: "active" },
  paused: { labelAr: "متوقف مؤقتًا", badgeKey: "paused" },
  reserved: { labelAr: "محجوز", badgeKey: "pending" },
  sold: { labelAr: "تم البيع", badgeKey: "resolved" },
  completed: { labelAr: "مكتمل", badgeKey: "resolved" },
  archived: { labelAr: "مؤرشف", badgeKey: "archived" },
  rejected: { labelAr: "مرفوض", badgeKey: "rejected" },
};

const LISTING_MODE_LABELS: Record<string, string> = {
  sale: "بيع",
  exchange: "تبادل",
  free: "إهداء مجاني",
};

const LISTING_CONDITION_LABELS: Record<string, string> = {
  new: "جديد",
  like_new: "كالجديد",
  very_good: "جيد جدًا",
  good: "جيد",
  acceptable: "مقبول",
};

const MODERATION_ACTION_LABELS: Record<string, string> = {
  "listing.reject": "رفض وإخفاء الإعلان",
  "listing.archive": "أرشفة الإعلان",
  "listing.restore": "استعادة الإعلان للنشاط",
};

export function getListingStatusMeta(status: ListingStatus): {
  labelAr: string;
  badgeKey: AdminStatusKey;
} {
  return LISTING_STATUS_META[status];
}

export function getListingModeLabelAr(mode: string): string {
  return LISTING_MODE_LABELS[mode] ?? mode;
}

export function getListingConditionLabelAr(condition: string): string {
  return LISTING_CONDITION_LABELS[condition] ?? condition;
}

export function getListingModerationActionLabelAr(action: string): string {
  return MODERATION_ACTION_LABELS[action] ?? action;
}

export function formatListingPriceAr(mode: string, priceEgp: number | null): string {
  if (mode === "free") return "مجاني";
  if (mode === "exchange" && (priceEgp === null || priceEgp === 0)) return "للتبادل";
  if (priceEgp === null) return "غير محدد";
  return `${priceEgp.toLocaleString("ar-EG")} ج.م`;
}

/**
 * Constructs a safe, direct per-object Storage URL for a known `listing_images.storage_path`.
 *
 * Security:
 * - Never calls bucket listing / browsing APIs.
 * - Rejects empty paths, absolute URLs, backslashes, and `..` path traversal segments.
 */
export function buildListingImageUrl(
  storagePath: string | null | undefined,
  supabaseBaseUrl?: string
): string | null {
  if (!storagePath || typeof storagePath !== "string") return null;

  const trimmed = storagePath.trim().replace(/^\/+/, "");
  if (
    trimmed.length === 0 ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.includes("://")
  ) {
    return null;
  }

  const base = (supabaseBaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!base.startsWith("https://")) return null;

  const encodedPath = trimmed
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${base}/storage/v1/object/public/listing-images/${encodedPath}`;
}
