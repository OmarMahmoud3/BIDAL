import { supabase } from '@/services';
import type { ListingMode } from '@/types';
import { isValidUuid } from '@/utils';

import { AVATAR_LIMITS } from '../constants';
import type {
  AvatarUploadAsset,
  EducationStage,
  ListingStatus,
  ProfileListingSummary,
  ProfileRow,
  ProfileServiceResult,
  ProfileUpdateInput,
  PublicMemberProfile,
} from '../types';
import { validateAvatarAsset } from '../utils/validation';

const AVATARS_BUCKET = 'avatars';

async function getVerifiedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.id) {
    return null;
  }
  return data.user.id;
}

function extractStoragePathFromPublicUrl(
  publicUrl: string | null | undefined
): string | null {
  if (!publicUrl) return null;
  const marker = `/storage/v1/object/public/${AVATARS_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx < 0) return null;
  const pathPart = publicUrl.slice(idx + marker.length).split('?')[0];
  return pathPart ? decodeURIComponent(pathPart) : null;
}

export async function fetchCurrentUserProfile(): Promise<
  ProfileServiceResult<ProfileRow>
> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لعرض الملف الشخصي.',
    };
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل بيانات الملف الشخصي حاليًا.',
    };
  }

  return { ok: true, data };
}

/**
 * Updates ONLY whitelisted editable columns on the authenticated user's own profile.
 * Never accepts or modifies `id` or `created_at`; RLS enforces `id = auth.uid()`.
 */
export async function updateCurrentUserProfile(
  input: ProfileUpdateInput
): Promise<ProfileServiceResult<ProfileRow>> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.',
    };
  }

  const normalizeOptional = (val: string | undefined): string | null => {
    const trimmed = (val ?? '').trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const { data, error } = await supabase
    .from('profiles')
    .update({
      full_name: input.fullName.trim(),
      governorate: normalizeOptional(input.governorate),
      city: normalizeOptional(input.city),
      education_stage: input.educationStage ?? null,
      grade_level: normalizeOptional(input.gradeLevel),
      school_name: normalizeOptional(input.schoolName),
      bio: normalizeOptional(input.bio),
    })
    .eq('id', userId)
    .select('*')
    .single();

  if (error || !data) {
    return {
      ok: false,
      errorMessage: 'تعذر حفظ تعديلات الملف الشخصي. يرجى المحاولة مرة أخرى.',
    };
  }

  return { ok: true, data };
}

/**
 * Validates image MIME type & size (<= 2 MB), uploads to `<auth.uid()>/avatar-<ts>.<ext>`
 * in Supabase Storage (`avatars` bucket), updates `profiles.avatar_url`, and removes
 * any previous avatar owned by the same user.
 */
export async function uploadCurrentUserAvatar(
  asset: AvatarUploadAsset,
  previousAvatarUrl?: string | null
): Promise<ProfileServiceResult<ProfileRow>> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.',
    };
  }

  const validation = validateAvatarAsset(asset);
  if (!validation.ok || !validation.mimeType || !validation.extension) {
    return {
      ok: false,
      errorMessage:
        validation.errorMessage ?? 'الصورة المختارة غير صالحة للرفع.',
    };
  }

  let arrayBuffer: ArrayBuffer;
  try {
    const response = await fetch(asset.uri);
    arrayBuffer = await response.arrayBuffer();
  } catch {
    return {
      ok: false,
      errorMessage: 'تعذر قراءة ملف الصورة المختار. يرجى اختيار صورة أخرى.',
    };
  }

  if (arrayBuffer.byteLength === 0) {
    return {
      ok: false,
      errorMessage: 'ملف الصورة فارغ. يرجى اختيار صورة أخرى.',
    };
  }

  if (arrayBuffer.byteLength > AVATAR_LIMITS.maxBytes) {
    return {
      ok: false,
      errorMessage: `حجم الصورة أكبر من الحد المسموح (${AVATAR_LIMITS.maxMegabytesLabel}). يرجى اختيار صورة أصغر.`,
    };
  }

  // Strictly scoped to authenticated user's folder (enforced by Storage RLS)
  const filePath = `${userId}/avatar-${Date.now()}.${validation.extension}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATARS_BUCKET)
    .upload(filePath, arrayBuffer, {
      contentType: validation.mimeType,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      errorMessage:
        'تعذر رفع الصورة الشخصية. تأكد من الاتصال بالإنترنت وحجم الصورة.',
    };
  }

  const { data: publicUrlData } = supabase.storage
    .from(AVATARS_BUCKET)
    .getPublicUrl(filePath);

  const { data: updatedProfile, error: updateError } = await supabase
    .from('profiles')
    .update({ avatar_url: publicUrlData.publicUrl })
    .eq('id', userId)
    .select('*')
    .single();

  if (updateError || !updatedProfile) {
    // Clean up newly uploaded orphan file on profile update failure
    await supabase.storage.from(AVATARS_BUCKET).remove([filePath]);
    return {
      ok: false,
      errorMessage: 'تم رفع الصورة لكن تعذر تحديث الملف الشخصي. حاول مرة أخرى.',
    };
  }

  // Best-effort cleanup of previous avatar inside the same user's folder
  const previousPath = extractStoragePathFromPublicUrl(previousAvatarUrl);
  if (
    previousPath &&
    previousPath !== filePath &&
    previousPath.startsWith(`${userId}/`)
  ) {
    await supabase.storage.from(AVATARS_BUCKET).remove([previousPath]);
  }

  return { ok: true, data: updatedProfile };
}

/**
 * Fetches the authenticated user's own listings (read-only display for Profile screen).
 */
export async function fetchCurrentUserListings(): Promise<
  ProfileServiceResult<ProfileListingSummary[]>
> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لعرض إعلاناتك.',
    };
  }

  const { data, error } = await supabase
    .from('listings')
    .select(
      'id, title, listing_mode, price_egp, status, governorate, city, created_at, categories(name_ar)'
    )
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل إعلاناتك حاليًا.',
    };
  }

  const listings: ProfileListingSummary[] = (data ?? []).map((row) => {
    const categoryRel = row.categories as
      | { name_ar?: string }
      | { name_ar?: string }[]
      | null;
    const categoryNameAr = Array.isArray(categoryRel)
      ? (categoryRel[0]?.name_ar ?? null)
      : (categoryRel?.name_ar ?? null);

    return {
      id: row.id,
      title: row.title,
      listingMode: row.listing_mode as ListingMode,
      priceEgp: row.price_egp,
      status: row.status as ListingStatus,
      governorate: row.governorate,
      city: row.city,
      categoryNameAr,
      createdAt: row.created_at,
    };
  });

  return { ok: true, data: listings };
}

/**
 * Fetches public non-sensitive profile data for any BIDAL member (seller or buyer).
 * - Strictly excludes private/optional school disclosure (`school_name`), email, and phone.
 * - Requires an authenticated session (enforced by Supabase RLS).
 */
export async function fetchPublicUserProfile(
  userId: string
): Promise<ProfileServiceResult<PublicMemberProfile> & { notFound?: boolean }> {
  if (!isValidUuid(userId)) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'رابط الملف الشخصي غير صالح.',
    };
  }

  const viewerId = await getVerifiedUserId();
  if (!viewerId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لعرض الملف الشخصي.',
    };
  }

  const [profileRes, blockRes] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, full_name, avatar_url, governorate, city, education_stage, grade_level, bio, created_at'
      )
      .eq('id', userId)
      .maybeSingle(),
    viewerId !== userId
      ? supabase
          .from('user_blocks')
          .select('blocked_id')
          .eq('blocker_id', viewerId)
          .eq('blocked_id', userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (profileRes.error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل بيانات المستخدم حاليًا. حاول مرة أخرى.',
    };
  }

  if (!profileRes.data) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'لم يتم العثور على هذا الملف الشخصي.',
    };
  }

  const row = profileRes.data;
  const stage =
    row.education_stage === 'primary' ||
    row.education_stage === 'preparatory' ||
    row.education_stage === 'secondary' ||
    row.education_stage === 'university' ||
    row.education_stage === 'other'
      ? (row.education_stage as EducationStage)
      : null;

  return {
    ok: true,
    data: {
      id: row.id,
      fullName: row.full_name,
      avatarUrl: row.avatar_url,
      governorate: row.governorate,
      city: row.city,
      educationStage: stage,
      gradeLevel: row.grade_level,
      bio: row.bio,
      createdAt: row.created_at,
      isBlockedByMe: Boolean(blockRes.data?.blocked_id),
    },
  };
}
