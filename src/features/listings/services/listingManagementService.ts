import { triggerServerPushDispatch } from '@/features/notifications';
import { supabase } from '@/services';
import { isValidUuid } from '@/utils';

import { LISTING_IMAGE_LIMITS } from '../constants';
import type {
  CreateListingFormInput,
  EditableListingData,
  ItemCondition,
  ListingStatus,
  SelectedListingImage,
  TransactionType,
} from '../types';
import {
  validateImageBinary,
  type AllowedImageMime,
} from '../utils/imageValidation';
import {
  parsePriceInput,
  validateCreateListingForm,
} from '../utils/validation';

const LISTING_IMAGES_BUCKET = 'listing-images';

async function getVerifiedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.id) {
    return null;
  }
  return data.user.id;
}

function getPublicUrl(storagePath: string): string {
  return supabase.storage.from(LISTING_IMAGES_BUCKET).getPublicUrl(storagePath)
    .data.publicUrl;
}

/**
 * Fetches an authenticated owner's own listing for editing.
 * Enforces `owner_id = auth.uid()` both in query and PostgreSQL RLS.
 */
export async function fetchOwnListingForEdit(listingId: string): Promise<{
  ok: boolean;
  data?: EditableListingData;
  notFound?: boolean;
  errorMessage?: string;
}> {
  if (!isValidUuid(listingId)) {
    return { ok: false, notFound: true, errorMessage: 'رابط الإعلان غير صالح.' };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول لتعديل الإعلان.' };
  }

  const { data: row, error } = await supabase
    .from('listings')
    .select(
      'id, owner_id, title, description, category_id, subject, grade_level, item_condition, price_egp, listing_mode, governorate, city, status, listing_images(id, storage_path, position)'
    )
    .eq('id', listingId)
    .eq('owner_id', userId)
    .maybeSingle();

  if (error) {
    return { ok: false, errorMessage: 'تعذر تحميل بيانات الإعلان.' };
  }

  if (!row) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'الإعلان غير موجود أو لا تملك صلاحية تعديله.',
    };
  }

  const sortedImages = [...(row.listing_images ?? [])].sort(
    (a, b) => a.position - b.position
  );

  const images: SelectedListingImage[] = sortedImages.map((img) => ({
    id: img.id,
    uri: getPublicUrl(img.storage_path),
    existingRowId: img.id,
    existingStoragePath: img.storage_path,
  }));

  return {
    ok: true,
    data: {
      id: row.id,
      title: row.title,
      description: row.description,
      categoryId: row.category_id,
      subject: row.subject ?? '',
      gradeLevel: row.grade_level ?? '',
      condition: row.item_condition as ItemCondition,
      priceText: row.price_egp != null ? String(row.price_egp) : '',
      transactionType: row.listing_mode as TransactionType,
      governorate: row.governorate,
      area: row.city ?? '',
      status: row.status as ListingStatus,
      images,
    },
  };
}

/**
 * Updates an owner's listing fields and synchronizes added, removed, and reordered images.
 * - Never sends or modifies `owner_id`.
 * - Magic-byte-validates all newly added images before touching DB or Storage.
 * - Only removes Storage files strictly prefixed with `${userId}/`.
 */
export async function updateOwnListingWithImages(
  listingId: string,
  input: CreateListingFormInput,
  nextImages: SelectedListingImage[],
  originalImages: SelectedListingImage[]
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isValidUuid(listingId)) {
    return { ok: false, errorMessage: 'معرّف الإعلان غير صالح.' };
  }

  const formErrors = validateCreateListingForm(input, nextImages);
  if (Object.keys(formErrors).length > 0) {
    return {
      ok: false,
      errorMessage:
        Object.values(formErrors)[0] ?? 'يرجى مراجعة بيانات الإعلان.',
    };
  }

  if (nextImages.length > LISTING_IMAGE_LIMITS.maxCount) {
    return {
      ok: false,
      errorMessage: `الحد الأقصى للصور هو ${LISTING_IMAGE_LIMITS.maxCount} صور فقط.`,
    };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'انتهت الجلسة. يرجى تسجيل الدخول.' };
  }

  // 1. Pre-validate all newly added local images by magic bytes
  const preparedNew = new Map<
    string,
    {
      buffer: ArrayBuffer;
      mimeType: AllowedImageMime;
      extension: 'jpg' | 'png' | 'webp';
    }
  >();

  for (const img of nextImages) {
    if (img.existingRowId) continue;

    let buffer: ArrayBuffer;
    try {
      const res = await fetch(img.uri);
      buffer = await res.arrayBuffer();
    } catch {
      return {
        ok: false,
        errorMessage: 'تعذر قراءة إحدى الصور الجديدة. يرجى اختيارها مجددًا.',
      };
    }

    const check = validateImageBinary(buffer);
    if (!check.ok || !check.mimeType || !check.extension) {
      return {
        ok: false,
        errorMessage: check.errorMessage ?? 'إحدى الصور غير صالحة للرفع.',
      };
    }

    preparedNew.set(img.id, {
      buffer,
      mimeType: check.mimeType,
      extension: check.extension,
    });
  }

  // 2. Update listing core fields (owner_id never modified)
  const parsedPrice = parsePriceInput(input.priceText);
  const priceEgp =
    input.transactionType === 'free'
      ? 0
      : parsedPrice !== null && !Number.isNaN(parsedPrice)
        ? parsedPrice
        : null;

  const normalizeOptional = (v: string): string | null => {
    const t = v.trim();
    return t.length > 0 ? t : null;
  };

  const { error: updateErr } = await supabase
    .from('listings')
    .update({
      title: input.title.trim(),
      description: input.description.trim(),
      category_id: input.categoryId.trim(),
      subject: normalizeOptional(input.subject),
      grade_level: normalizeOptional(input.gradeLevel),
      item_condition: input.condition as NonNullable<typeof input.condition>,
      listing_mode: input.transactionType,
      price_egp: priceEgp,
      governorate: input.governorate.trim(),
      city: normalizeOptional(input.area),
    })
    .eq('id', listingId)
    .eq('owner_id', userId);

  if (updateErr) {
    return {
      ok: false,
      errorMessage: 'تعذر حفظ تعديلات الإعلان. تحقق من الصلاحيات والبيانات.',
    };
  }

  // 3. Upload newly added images & track uploaded paths for rollback
  const newlyUploadedPaths: string[] = [];
  const finalOrderedPaths: string[] = [];

  try {
    for (let i = 0; i < nextImages.length; i += 1) {
      const img = nextImages[i];
      if (img.existingStoragePath) {
        finalOrderedPaths.push(img.existingStoragePath);
        continue;
      }

      const prepared = preparedNew.get(img.id);
      if (!prepared) continue;

      const storagePath = `${userId}/${listingId}/${i}-${Date.now()}.${prepared.extension}`;
      const { error: uploadErr } = await supabase.storage
        .from(LISTING_IMAGES_BUCKET)
        .upload(storagePath, prepared.buffer, {
          contentType: prepared.mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadErr) {
        throw new Error('UPLOAD_FAILED');
      }

      newlyUploadedPaths.push(storagePath);
      finalOrderedPaths.push(storagePath);
    }

    // 4. Replace listing_images ordering cleanly under RLS (avoids UNIQUE(listing_id, position) collisions)
    const { error: clearErr } = await supabase
      .from('listing_images')
      .delete()
      .eq('listing_id', listingId)
      .eq('owner_id', userId);

    if (clearErr) {
      throw new Error('SYNC_IMAGES_FAILED');
    }

    if (finalOrderedPaths.length > 0) {
      const rows = finalOrderedPaths.map((storagePath, position) => ({
        listing_id: listingId,
        owner_id: userId,
        storage_path: storagePath,
        position,
      }));

      const { error: insertErr } = await supabase
        .from('listing_images')
        .insert(rows);

      if (insertErr) {
        throw new Error('SYNC_IMAGES_FAILED');
      }
    }

    // 5. Remove removed Storage files ONLY inside authenticated user's own folder
    const keptSet = new Set(finalOrderedPaths);
    const removedOwnPaths = originalImages
      .map((o) => o.existingStoragePath)
      .filter(
        (p): p is string =>
          Boolean(p) &&
          !keptSet.has(p as string) &&
          (p as string).startsWith(`${userId}/`)
      );

    if (removedOwnPaths.length > 0) {
      await supabase.storage
        .from(LISTING_IMAGES_BUCKET)
        .remove(removedOwnPaths)
        .catch(() => undefined);
    }

    return { ok: true };
  } catch {
    // Roll back ONLY newly uploaded user-owned files on failure
    const ownNewPaths = newlyUploadedPaths.filter((p) =>
      p.startsWith(`${userId}/`)
    );
    if (ownNewPaths.length > 0) {
      await supabase.storage
        .from(LISTING_IMAGES_BUCKET)
        .remove(ownNewPaths)
        .catch(() => undefined);
    }
    return {
      ok: false,
      errorMessage: 'تعذر تحديث صور الإعلان. يرجى المحاولة مرة أخرى.',
    };
  }
}

/**
 * Transitions an owner's listing status (pause, reactivate, mark as sold).
 * Enforced server-side by RLS + `trg_listings_enforce_update_rules`.
 */
export async function updateOwnListingStatus(
  listingId: string,
  nextStatus: 'active' | 'paused' | 'sold'
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isValidUuid(listingId)) {
    return { ok: false, errorMessage: 'معرّف الإعلان غير صالح.' };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { error } = await supabase
    .from('listings')
    .update({ status: nextStatus })
    .eq('id', listingId)
    .eq('owner_id', userId);

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('rejected')) {
      return {
        ok: false,
        errorMessage: 'لا يمكن إعادة تفعيل إعلان مرفوض من الإدارة.',
      };
    }
    if (msg.includes('sold') || msg.includes('completed')) {
      return {
        ok: false,
        errorMessage: 'لا يمكن إعادة تفعيل إعلان تم بيعه أو إكماله.',
      };
    }
    return {
      ok: false,
      errorMessage: 'تعذر تحديث حالة الإعلان. يرجى المحاولة مرة أخرى.',
    };
  }

  triggerServerPushDispatch('listing_status', listingId);
  return { ok: true };
}

/**
 * Permanently deletes an owner's listing and cleans up ONLY its own Storage images.
 */
export async function deleteOwnListing(
  listingId: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (!isValidUuid(listingId)) {
    return { ok: false, errorMessage: 'معرّف الإعلان غير صالح.' };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { data: imgRows } = await supabase
    .from('listing_images')
    .select('storage_path')
    .eq('listing_id', listingId)
    .eq('owner_id', userId);

  const { error } = await supabase
    .from('listings')
    .delete()
    .eq('id', listingId)
    .eq('owner_id', userId);

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر حذف الإعلان. تأكد من صلاحياتك وحاول مرة أخرى.',
    };
  }

  const ownStoragePaths = (imgRows ?? [])
    .map((r) => r.storage_path)
    .filter((p) => p.startsWith(`${userId}/`));

  if (ownStoragePaths.length > 0) {
    await supabase.storage
      .from(LISTING_IMAGES_BUCKET)
      .remove(ownStoragePaths)
      .catch(() => undefined);
  }

  return { ok: true };
}
