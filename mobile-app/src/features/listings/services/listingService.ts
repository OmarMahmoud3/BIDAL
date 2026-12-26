import { supabase } from '@/services';

import { LISTING_IMAGE_LIMITS } from '../constants';
import type {
  CreateListingFormInput,
  CreateListingServiceResult,
  SelectedListingImage,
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

interface PreparedImageUpload {
  buffer: ArrayBuffer;
  mimeType: AllowedImageMime;
  extension: 'jpg' | 'png' | 'webp';
  position: number;
}

async function cleanupUploadedFilesSafely(
  userId: string,
  paths: string[]
): Promise<void> {
  // Strictly restrict cleanup to paths owned by the authenticated user
  const ownPaths = paths.filter((p) => p.startsWith(`${userId}/`));
  if (ownPaths.length === 0) return;
  await supabase.storage
    .from(LISTING_IMAGES_BUCKET)
    .remove(ownPaths)
    .catch(() => undefined);
}

/**
 * Publishes a new listing and uploads its validated images atomically-by-cleanup:
 * 1. Derives owner_id strictly from verified Supabase Auth user (never client input).
 * 2. Validates form data and inspects ACTUAL binary magic bytes of all images first.
 * 3. Inserts into `public.listings` (RLS verifies owner_id + active category).
 * 4. Uploads images to `listing-images/<userId>/<listingId>/<position>-<ts>.<ext>`.
 * 5. Inserts `public.listing_images` rows with exact ordering.
 * 6. On any partial failure, deletes only newly uploaded user-owned files and the new listing row.
 */
export async function createListingWithImages(
  input: CreateListingFormInput,
  images: SelectedListingImage[]
): Promise<CreateListingServiceResult> {
  // 1. Validate form fields
  const formErrors = validateCreateListingForm(input, images);
  if (Object.keys(formErrors).length > 0) {
    const firstError = Object.values(formErrors)[0];
    return {
      ok: false,
      errorMessage: firstError ?? 'يرجى مراجعة بيانات الإعلان المدخلة.',
    };
  }

  if (images.length > LISTING_IMAGE_LIMITS.maxCount) {
    return {
      ok: false,
      errorMessage: `الحد الأقصى للصور هو ${LISTING_IMAGE_LIMITS.maxCount} صور فقط.`,
    };
  }

  // 2. Verify authenticated user identity server-side
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (userError || !userId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول أولًا لنشر إعلان.',
    };
  }

  // 3. Read and magic-byte-validate ALL selected images BEFORE any DB or Storage writes
  const preparedImages: PreparedImageUpload[] = [];
  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    let buffer: ArrayBuffer;
    try {
      const response = await fetch(img.uri);
      buffer = await response.arrayBuffer();
    } catch {
      return {
        ok: false,
        errorMessage: `تعذر قراءة الصورة رقم ${i + 1}. يرجى إزالتها أو اختيار صورة أخرى.`,
      };
    }

    const binaryCheck = validateImageBinary(buffer);
    if (!binaryCheck.ok || !binaryCheck.mimeType || !binaryCheck.extension) {
      return {
        ok: false,
        errorMessage:
          binaryCheck.errorMessage ?? `الصورة رقم ${i + 1} غير صالحة للرفع.`,
      };
    }

    preparedImages.push({
      buffer,
      mimeType: binaryCheck.mimeType,
      extension: binaryCheck.extension,
      position: i,
    });
  }

  // 4. Compute safe price_egp value
  const parsedPrice = parsePriceInput(input.priceText);
  const priceEgp =
    input.transactionType === 'free'
      ? 0
      : parsedPrice !== null && !Number.isNaN(parsedPrice)
        ? parsedPrice
        : null;

  const normalizeOptional = (v: string): string | null => {
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  // 5. Insert listing row (owner_id strictly derived from verified auth user)
  const { data: createdListing, error: listingError } = await supabase
    .from('listings')
    .insert({
      owner_id: userId,
      category_id: input.categoryId.trim(),
      title: input.title.trim(),
      description: input.description.trim(),
      listing_mode: input.transactionType,
      price_egp: priceEgp,
      currency: 'EGP',
      item_condition: input.condition as NonNullable<typeof input.condition>,
      subject: normalizeOptional(input.subject),
      grade_level: normalizeOptional(input.gradeLevel),
      governorate: input.governorate.trim(),
      city: normalizeOptional(input.area),
      status: 'active',
    })
    .select('id')
    .single();

  if (listingError || !createdListing?.id) {
    return {
      ok: false,
      errorMessage:
        'تعذر حفظ الإعلان. تأكد من صحة البيانات والتصنيف ثم حاول مرة أخرى.',
    };
  }

  const listingId = createdListing.id;
  const uploadedPaths: string[] = [];

  // 6. Upload images and save paths to listing_images; rollback cleanly on partial failure
  try {
    const imageRowsToInsert: {
      listing_id: string;
      owner_id: string;
      storage_path: string;
      position: number;
    }[] = [];

    for (const item of preparedImages) {
      const storagePath = `${userId}/${listingId}/${item.position}-${Date.now()}.${item.extension}`;

      const { error: uploadError } = await supabase.storage
        .from(LISTING_IMAGES_BUCKET)
        .upload(storagePath, item.buffer, {
          contentType: item.mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw new Error('IMAGE_UPLOAD_FAILED');
      }

      uploadedPaths.push(storagePath);
      imageRowsToInsert.push({
        listing_id: listingId,
        owner_id: userId,
        storage_path: storagePath,
        position: item.position,
      });
    }

    if (imageRowsToInsert.length > 0) {
      const { error: imgRowsError } = await supabase
        .from('listing_images')
        .insert(imageRowsToInsert);

      if (imgRowsError) {
        throw new Error('LISTING_IMAGES_INSERT_FAILED');
      }
    }

    return {
      ok: true,
      listingId,
      uploadedImagesCount: uploadedPaths.length,
    };
  } catch (err) {
    // Roll back ONLY files uploaded by this user in this operation + the newly created listing row
    await cleanupUploadedFilesSafely(userId, uploadedPaths);
    await supabase
      .from('listings')
      .delete()
      .eq('id', listingId)
      .eq('owner_id', userId);

    const isUploadErr =
      err instanceof Error && err.message === 'IMAGE_UPLOAD_FAILED';

    return {
      ok: false,
      errorMessage: isUploadErr
        ? 'تعذر رفع إحدى الصور، وتم إلغاء النشر وتنظيف الملفات المؤقتة بأمان. حاول مرة أخرى.'
        : 'تعذر حفظ صور الإعلان، وتم إلغاء العملية وتنظيف الملفات المرفوعة بأمان. حاول مرة أخرى.',
    };
  }
}
