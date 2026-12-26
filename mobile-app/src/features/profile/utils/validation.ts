import { AVATAR_LIMITS } from '../constants';
import type { AvatarUploadAsset, ProfileUpdateInput } from '../types';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

const PHONE_PATTERN = /(?:\+?20|01[0125])\s*[\d\s-]{8,}/;

export interface ProfileFormErrors {
  fullName?: string;
  governorate?: string;
  city?: string;
  gradeLevel?: string;
  schoolName?: string;
  bio?: string;
}

export function validateProfileForm(
  input: ProfileUpdateInput
): ProfileFormErrors {
  const errors: ProfileFormErrors = {};

  const fullName = input.fullName.trim();
  if (!fullName) {
    errors.fullName = 'يرجى إدخال الاسم الكامل.';
  } else if (fullName.length < 2) {
    errors.fullName = 'الاسم يجب أن يكون حرفين على الأقل.';
  } else if (fullName.length > 100) {
    errors.fullName = 'الاسم يجب ألا يتجاوز 100 حرف.';
  }

  const governorate = input.governorate.trim();
  if (governorate.length > 80) {
    errors.governorate = 'اسم المحافظة يجب ألا يتجاوز 80 حرفًا.';
  }

  const city = input.city.trim();
  if (city.length > 80) {
    errors.city = 'اسم المنطقة يجب ألا يتجاوز 80 حرفًا.';
  } else if (PHONE_PATTERN.test(city)) {
    errors.city = 'لحماية خصوصيتك، لا تكتب رقم هاتف في خانة المنطقة.';
  }

  const gradeLevel = (input.gradeLevel ?? '').trim();
  if (gradeLevel.length > 60) {
    errors.gradeLevel = 'الصف الدراسي يجب ألا يتجاوز 60 حرفًا.';
  }

  const schoolName = (input.schoolName ?? '').trim();
  if (schoolName.length > 120) {
    errors.schoolName = 'اسم المدرسة يجب ألا يتجاوز 120 حرفًا.';
  }

  const bio = (input.bio ?? '').trim();
  if (bio.length > 400) {
    errors.bio = 'النبذة التعريفية يجب ألا تتجاوز 400 حرف.';
  } else if (PHONE_PATTERN.test(bio)) {
    errors.bio = 'لحماية خصوصيتك، لا تضع رقم هاتفك في النبذة العامة.';
  }

  return errors;
}

export function resolveAvatarMimeType(
  asset: AvatarUploadAsset
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const rawMime = asset.mimeType?.toLowerCase().trim();
  if (rawMime === 'image/jpg' || rawMime === 'image/jpeg') {
    return 'image/jpeg';
  }
  if (rawMime === 'image/png') {
    return 'image/png';
  }
  if (rawMime === 'image/webp') {
    return 'image/webp';
  }

  const source = (asset.fileName ?? asset.uri).toLowerCase();
  if (source.endsWith('.jpg') || source.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (source.endsWith('.png')) {
    return 'image/png';
  }
  if (source.endsWith('.webp')) {
    return 'image/webp';
  }

  return null;
}

export function validateAvatarAsset(asset: AvatarUploadAsset): {
  ok: boolean;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  extension?: 'jpg' | 'png' | 'webp';
  errorMessage?: string;
} {
  if (!asset.uri) {
    return {
      ok: false,
      errorMessage: 'لم يتم اختيار صورة صالحة.',
    };
  }

  const mimeType = resolveAvatarMimeType(asset);
  if (
    !mimeType ||
    !(AVATAR_LIMITS.allowedMimeTypes as readonly string[]).includes(mimeType)
  ) {
    return {
      ok: false,
      errorMessage: 'نوع الصورة غير مدعوم. يُسمح فقط بصور JPG أو PNG أو WebP.',
    };
  }

  if (
    typeof asset.fileSize === 'number' &&
    asset.fileSize > AVATAR_LIMITS.maxBytes
  ) {
    return {
      ok: false,
      errorMessage: `حجم الصورة أكبر من الحد المسموح (${AVATAR_LIMITS.maxMegabytesLabel}). يرجى اختيار صورة أصغر.`,
    };
  }

  const extension =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
        ? 'webp'
        : 'jpg';

  return { ok: true, mimeType, extension };
}

export function formatMemberSinceAr(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return 'عضو جديد في بِدَال';
  }

  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 'عضو في بِدَال';
  }

  const month = ARABIC_MONTHS[date.getMonth()] ?? '';
  const year = date.getFullYear();
  return `عضو منذ ${month} ${year}`;
}

export function getProfileInitials(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? '').trim();
  if (!trimmed) return 'ب';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 1);
  }
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`;
}
