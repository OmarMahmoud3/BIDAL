export type TransactionStatus =
  | 'pending_buyer_confirmation'
  | 'completed'
  | 'cancelled';

export interface ConversationTransactionInfo {
  id: string;
  listingId: string;
  conversationId: string;
  sellerId: string;
  buyerId: string;
  transactionType: 'sale' | 'exchange' | 'free';
  status: TransactionStatus;
  sellerConfirmedAt: string;
  buyerConfirmedAt: string | null;
  completedAt: string | null;
}

export interface SellerRatingItem {
  id: string;
  transactionId: string;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  raterId: string;
  raterName: string;
  raterAvatarUrl: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerRatingSummary {
  sellerId: string;
  averageRating: number;
  ratingsCount: number;
}

export interface ConversationTransactionState {
  transaction: ConversationTransactionInfo | null;
  existingRating: SellerRatingItem | null;
  currentUserRole: 'seller' | 'buyer' | null;
  listingStatus: string | null;
  listingId: string;
  sellerId: string;
  buyerId: string;
}

export const RATING_LIMITS = {
  minStars: 1,
  maxStars: 5,
  maxCommentLength: 500,
} as const;

export const RATING_STAR_LABELS: Record<number, string> = {
  1: 'سيء جدًا',
  2: 'سيء',
  3: 'مقبول',
  4: 'جيد جدًا',
  5: 'ممتاز',
};
