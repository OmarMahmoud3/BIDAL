import type { ListingMode, Tables } from '@/types';

export type EducationStage =
  | 'primary'
  | 'preparatory'
  | 'secondary'
  | 'university'
  | 'other';

export type ListingStatus =
  | 'draft'
  | 'active'
  | 'paused'
  | 'reserved'
  | 'sold'
  | 'completed'
  | 'archived'
  | 'rejected';

export type ProfileRow = Tables<'profiles'>;

export interface PublicMemberProfile {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  governorate: string | null;
  city: string | null;
  educationStage: EducationStage | null;
  gradeLevel: string | null;
  bio: string | null;
  createdAt: string;
  isBlockedByMe: boolean;
}

export interface ProfileUpdateInput {
  fullName: string;
  governorate: string;
  city: string;
  educationStage?: EducationStage | null;
  gradeLevel?: string;
  schoolName?: string;
  bio?: string;
}

export interface AvatarUploadAsset {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  fileName?: string | null;
}

export interface ProfileListingSummary {
  id: string;
  title: string;
  listingMode: ListingMode;
  priceEgp: number | null;
  status: ListingStatus;
  governorate: string;
  city: string | null;
  categoryNameAr: string | null;
  createdAt: string;
}

export interface ProfileServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}
