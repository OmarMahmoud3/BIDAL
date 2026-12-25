import type { ListingMode, Tables } from '@/types';

export type TransactionType = ListingMode; // 'sale' | 'exchange' | 'free'

export type ItemCondition =
  | 'new'
  | 'like_new'
  | 'very_good'
  | 'good'
  | 'acceptable';

export type ListingStatus =
  | 'draft'
  | 'active'
  | 'paused'
  | 'reserved'
  | 'sold'
  | 'completed'
  | 'archived'
  | 'rejected';

export type ReportReason =
  | 'spam'
  | 'inappropriate'
  | 'scam'
  | 'wrong_category'
  | 'already_sold'
  | 'other';

export type ListingRow = Tables<'listings'>;

export interface SelectedListingImage {
  id: string;
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  fileName?: string | null;
  /** Present only for already-uploaded existing images in Supabase Storage */
  existingRowId?: string;
  existingStoragePath?: string;
}

export interface EditableListingData {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  subject: string;
  gradeLevel: string;
  condition: ItemCondition;
  priceText: string;
  transactionType: TransactionType;
  governorate: string;
  area: string;
  status: ListingStatus;
  images: SelectedListingImage[];
}

export interface CreateListingFormInput {
  title: string;
  description: string;
  categoryId: string;
  subject: string;
  gradeLevel: string;
  condition: ItemCondition | null;
  priceText: string;
  transactionType: TransactionType;
  governorate: string;
  area: string;
}

export interface CreateListingServiceResult {
  ok: boolean;
  listingId?: string;
  uploadedImagesCount?: number;
  errorMessage?: string;
}

export interface ListingCardItem {
  id: string;
  ownerId: string;
  title: string;
  priceEgp: number | null;
  transactionType: TransactionType;
  condition: ItemCondition;
  status: ListingStatus;
  governorate: string;
  area: string | null;
  categoryId: string;
  categoryNameAr: string | null;
  coverImageUrl: string | null;
  createdAt: string;
}

export interface ListingSellerPublicInfo {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  governorate: string | null;
  area: string | null;
  createdAt: string;
}

export interface ListingDetailItem extends ListingCardItem {
  description: string;
  subject: string | null;
  gradeLevel: string | null;
  exchangePreferences: string | null;
  imageUrls: string[];
  seller: ListingSellerPublicInfo | null;
  isFavorited: boolean;
}

export interface PaginatedListingsResult {
  ok: boolean;
  items: ListingCardItem[];
  hasMore: boolean;
  errorMessage?: string;
}
