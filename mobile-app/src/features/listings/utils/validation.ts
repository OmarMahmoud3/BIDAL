import { LISTING_IMAGE_LIMITS } from '../constants';
import type { CreateListingFormInput, SelectedListingImage } from '../types';

const PHONE_PATTERN = /(?:\+?20|01[0125])\s*[\d\s-]{8,}/;

export interface CreateListingFormErrors {
  title?: string;
  description?: string;
  categoryId?: string;
  subject?: string;
  gradeLevel?: string;
  condition?: string;
  priceText?: string;
  governorate?: string;
  area?: string;
  images?: string;
}

export function parsePriceInput(priceText: string): number | null {
  const normalized = priceText.trim().replace(/[٠-٩]/g, (d) =>
    String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  );
  if (!normalized) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return Number.NaN;
  }
  return Number(normalized);
}

export function validateCreateListingForm(
  input: CreateListingFormInput,
  images: SelectedListingImage[]
): CreateListingFormErrors {
  const errors: CreateListingFormErrors = {};

  const title = input.title.trim();
  if (!title) {
    errors.title = 'يرجى إدخال عنوان الإعلان.';
  } else if (title.length < 3) {
    errors.title = 'عنوان الإعلان يجب أن يكون 3 أحرف على الأقل.';
  } else if (title.length > 120) {
    errors.title = 'عنوان الإعلان يجب ألا يتجاوز 120 حرفًا.';
  }

  const description = input.description.trim();
  if (!description) {
    errors.description = 'يرجى إدخال وصف للإعلان.';
  } else if (description.length < 10) {
    errors.description = 'الوصف يجب أن يكون 10 أحرف على الأقل.';
  } else if (description.length > 2000) {
    errors.description = 'الوصف يجب ألا يتجاوز 2000 حرف.';
  }

  if (!input.categoryId.trim()) {
    errors.categoryId = 'يرجى اختيار التصنيف المناسب.';
  }

  if (input.subject.trim().length > 100) {
    errors.subject = 'اسم المادة يجب ألا يتجاوز 100 حرف.';
  }

  if (input.gradeLevel.trim().length > 60) {
    errors.gradeLevel = 'الصف الدراسي يجب ألا يتجاوز 60 حرفًا.';
  }

  if (!input.condition) {
    errors.condition = 'يرجى تحديد حالة المنتج.';
  }

  // Price validation per transaction_type
  if (input.transactionType === 'free') {
    const parsed = parsePriceInput(input.priceText);
    if (parsed !== null && (Number.isNaN(parsed) || parsed !== 0)) {
      errors.priceText = 'سعر الإهداء يجب أن يكون 0 ج.م.';
    }
  } else if (input.transactionType === 'sale') {
    const parsed = parsePriceInput(input.priceText);
    if (parsed === null || Number.isNaN(parsed)) {
      errors.priceText = 'يرجى إدخال سعر صحيح بالجنيه المصري.';
    } else if (parsed < 0) {
      errors.priceText = 'لا يُسمح بسعر سالب.';
    } else if (parsed === 0) {
      errors.priceText = 'سعر البيع يجب أن يكون أكبر من 0 ج.م (أو اختر إهداء).';
    }
  } else if (input.transactionType === 'exchange') {
    const parsed = parsePriceInput(input.priceText);
    if (parsed !== null) {
      if (Number.isNaN(parsed)) {
        errors.priceText = 'صيغة المبلغ غير صحيحة.';
      } else if (parsed < 0) {
        errors.priceText = 'لا يُسمح بمبلغ سالب.';
      }
    }
  }

  const governorate = input.governorate.trim();
  if (!governorate) {
    errors.governorate = 'يرجى اختيار المحافظة.';
  } else if (governorate.length < 2 || governorate.length > 80) {
    errors.governorate = 'اسم المحافظة غير صالح.';
  }

  const area = input.area.trim();
  if (area.length > 80) {
    errors.area = 'اسم المنطقة يجب ألا يتجاوز 80 حرفًا.';
  } else if (PHONE_PATTERN.test(area)) {
    errors.area = 'لحماية خصوصيتك، لا تكتب رقم هاتف في خانة المنطقة.';
  }

  if (images.length > LISTING_IMAGE_LIMITS.maxCount) {
    errors.images = `الحد الأقصى للصور هو ${LISTING_IMAGE_LIMITS.maxCount} صور فقط.`;
  }

  return errors;
}
