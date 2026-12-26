export const LISTING_STATUSES = [
  "draft",
  "active",
  "paused",
  "reserved",
  "sold",
  "completed",
  "archived",
  "rejected",
] as const;

export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const MODERATION_TARGET_STATUSES = ["rejected", "archived", "active"] as const;

export type ListingModerationTargetStatus = (typeof MODERATION_TARGET_STATUSES)[number];

export const LISTING_MODES = ["sale", "exchange", "free"] as const;
export type ListingMode = (typeof LISTING_MODES)[number];

export const LISTING_CONDITIONS = ["new", "like_new", "very_good", "good", "acceptable"] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

export interface ListingSellerSummary {
  id: string;
  fullName: string;
  governorate: string | null;
  city?: string | null;
  accountStatus: string;
  createdAt?: string | null;
}

export interface ListingImageItem {
  id: string;
  storagePath: string;
  imageUrl: string | null;
  position: number;
  createdAt: string;
}

export interface ListingModerationEvent {
  id: string;
  action: string;
  actorRole: string;
  reason: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  createdAt: string;
}

export interface AdminListingListItem {
  id: string;
  title: string;
  categoryId: string;
  categoryNameAr: string;
  listingMode: string;
  priceEgp: number | null;
  currency: string;
  itemCondition: string;
  governorate: string;
  city: string | null;
  status: ListingStatus;
  createdAt: string;
  updatedAt: string;
  primaryImagePath: string | null;
  primaryImageUrl: string | null;
  seller: ListingSellerSummary;
  reportsCount: number;
}

export interface AdminListingDetail {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  categoryNameAr: string;
  listingMode: string;
  priceEgp: number | null;
  currency: string;
  exchangePreferences: string | null;
  itemCondition: string;
  subject: string | null;
  gradeLevel: string | null;
  governorate: string;
  city: string | null;
  status: ListingStatus;
  createdAt: string;
  updatedAt: string;
  reportsCount: number;
  transactionsCount: number;
  seller: ListingSellerSummary | null;
  images: ListingImageItem[];
  moderationHistory: ListingModerationEvent[];
}

export interface CategoryFilterOption {
  id: string;
  nameAr: string;
}

export interface AdminListingListFilters {
  search?: string | null;
  categoryId?: string | null;
  status?: string | null;
  page?: number;
  pageSize?: number;
}

export interface NormalizedListingListFilters {
  search: string;
  categoryId: string;
  status: ListingStatus | "all";
  page: number;
  pageSize: number;
}

export interface PaginatedListingsResult {
  items: AdminListingListItem[];
  total: number;
  page: number;
  pageSize: number;
  filters: NormalizedListingListFilters;
  categories: CategoryFilterOption[];
}

export interface ModeratedListingResult {
  listingId: string;
  status: ListingStatus;
  updatedAt: string;
}
