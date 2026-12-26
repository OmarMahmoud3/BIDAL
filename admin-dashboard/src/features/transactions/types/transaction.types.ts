export const TRANSACTION_STATUSES = [
  "pending_buyer_confirmation",
  "completed",
  "cancelled",
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const TRANSACTION_TYPES = ["sale", "exchange", "free"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export interface TransactionPartyRef {
  id: string;
  fullName: string;
  governorate: string | null;
  accountStatus: string;
}

export interface TransactionListingRef {
  id: string;
  title: string;
  status: string;
  listingMode: string;
  priceEgp: number | null;
  governorate: string;
}

export interface TransactionLinkedRating {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTransactionListItem {
  id: string;
  status: TransactionStatus;
  transactionType: TransactionType;
  listingId: string;
  listingTitle: string | null;
  listingStatus: string | null;
  sellerId: string;
  sellerName: string | null;
  buyerId: string;
  buyerName: string | null;
  hasRating: boolean;
  ratingValue: number | null;
  sellerConfirmedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

export interface AdminTransactionDetail {
  id: string;
  status: TransactionStatus;
  transactionType: TransactionType;
  conversationId: string;
  sellerConfirmedAt: string;
  buyerConfirmedAt: string | null;
  completedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  listing: TransactionListingRef | null;
  seller: TransactionPartyRef | null;
  buyer: TransactionPartyRef | null;
  rating: TransactionLinkedRating | null;
}

export interface AdminSellerRatingItem {
  id: string;
  transactionId: string;
  listingId: string;
  listingTitle: string | null;
  sellerId: string;
  sellerName: string | null;
  raterId: string;
  raterName: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface SellerRatingSummaryItem {
  sellerId: string;
  sellerName: string;
  ratingsCount: number;
  averageRating: number;
}

export interface OverallRatingsSummary {
  totalRatings: number;
  averageRating: number | null;
  ratedSellersCount: number;
}

export interface AdminTransactionListFilters {
  status?: string | null;
  type?: string | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}

export interface NormalizedTransactionListFilters {
  status: TransactionStatus | "all";
  type: TransactionType | "all";
  search: string;
  page: number;
  pageSize: number;
}

export interface PaginatedTransactionsResult {
  items: AdminTransactionListItem[];
  total: number;
  page: number;
  pageSize: number;
  filters: NormalizedTransactionListFilters;
}

export interface AdminRatingListFilters {
  minRating?: number | null;
  maxRating?: number | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}

export interface NormalizedRatingListFilters {
  minRating: number | null;
  maxRating: number | null;
  search: string;
  page: number;
  pageSize: number;
}

export interface PaginatedRatingsResult {
  overall: OverallRatingsSummary;
  summaries: SellerRatingSummaryItem[];
  items: AdminSellerRatingItem[];
  total: number;
  page: number;
  pageSize: number;
  filters: NormalizedRatingListFilters;
}
