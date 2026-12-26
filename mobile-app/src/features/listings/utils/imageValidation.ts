import { LISTING_IMAGE_LIMITS } from '../constants';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ValidatedImageBinary {
  ok: boolean;
  mimeType?: AllowedImageMime;
  extension?: 'jpg' | 'png' | 'webp';
  errorMessage?: string;
}

/**
 * Inspects actual binary magic bytes to determine the true image format.
 * Never trusts file extensions or client-provided MIME strings alone.
 */
export function detectActualImageMime(
  bytes: Uint8Array
): AllowedImageMime | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function validateImageBinary(
  buffer: ArrayBuffer
): ValidatedImageBinary {
  if (buffer.byteLength === 0) {
    return {
      ok: false,
      errorMessage: 'أحد ملفات الصور فارغ. يرجى إزالته أو اختيار صورة أخرى.',
    };
  }

  if (buffer.byteLength > LISTING_IMAGE_LIMITS.maxBytes) {
    return {
      ok: false,
      errorMessage: `حجم إحدى الصور يتجاوز الحد الأقصى (${LISTING_IMAGE_LIMITS.maxMegabytesLabel}).`,
    };
  }

  const bytes = new Uint8Array(buffer);
  const actualMime = detectActualImageMime(bytes);

  if (
    !actualMime ||
    !(LISTING_IMAGE_LIMITS.allowedMimeTypes as readonly string[]).includes(
      actualMime
    )
  ) {
    return {
      ok: false,
      errorMessage:
        'صيغة أحد الملفات غير معتمدة. يُسمح فقط بصور JPG أو PNG أو WebP حقيقية.',
    };
  }

  const extension =
    actualMime === 'image/png'
      ? 'png'
      : actualMime === 'image/webp'
        ? 'webp'
        : 'jpg';

  return {
    ok: true,
    mimeType: actualMime,
    extension,
  };
}

export function reorderList<T>(
  items: T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
