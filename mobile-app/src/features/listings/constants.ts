import type { BadgeTone } from '@/components';

import type {
  ItemCondition,
  ListingStatus,
  ReportReason,
  TransactionType,
} from './types';

export const LISTING_IMAGE_LIMITS = {
  maxCount: 5,
  maxBytes: 5 * 1024 * 1024, // 5 MB — matches Supabase Storage listing-images bucket
  maxMegabytesLabel: '5 ميجابايت',
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const;

export const TRANSACTION_TYPES: {
  value: TransactionType;
  labelAr: string;
  hintAr: string;
}[] = [
  { value: 'exchange', labelAr: 'تبادل', hintAr: 'تبادل بكتاب أو أداة أخرى' },
  { value: 'sale', labelAr: 'بيع', hintAr: 'بيع بسعر بالجنيه المصري' },
  { value: 'free', labelAr: 'إهداء', hintAr: 'تبرع مجاني لزملائك (0 ج.م)' },
];

export const ITEM_CONDITIONS: {
  value: ItemCondition;
  labelAr: string;
}[] = [
  { value: 'new', labelAr: 'جديد' },
  { value: 'like_new', labelAr: 'كالجديد' },
  { value: 'very_good', labelAr: 'جيد جدًا' },
  { value: 'good', labelAr: 'جيد' },
  { value: 'acceptable', labelAr: 'مقبول' },
];

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  new: 'جديد',
  like_new: 'كالجديد',
  very_good: 'جيد جدًا',
  good: 'جيد',
  acceptable: 'مقبول',
};

export const AVAILABILITY_META: Record<
  ListingStatus,
  { labelAr: string; tone: BadgeTone }
> = {
  active: { labelAr: 'متاح', tone: 'success' },
  paused: { labelAr: 'متوقف مؤقتًا', tone: 'warning' },
  reserved: { labelAr: 'محجوز', tone: 'warning' },
  sold: { labelAr: 'تم البيع', tone: 'neutral' },
  completed: { labelAr: 'مكتمل', tone: 'neutral' },
  draft: { labelAr: 'مسودة', tone: 'neutral' },
  archived: { labelAr: 'غير متاح', tone: 'neutral' },
  rejected: { labelAr: 'مرفوض', tone: 'error' },
};

export const REPORT_REASONS: {
  value: ReportReason;
  labelAr: string;
}[] = [
  { value: 'spam', labelAr: 'إعلان مكرر أو مزعج' },
  { value: 'inappropriate', labelAr: 'محتوى غير لائق' },
  { value: 'scam', labelAr: 'اشتباه احتيال' },
  { value: 'wrong_category', labelAr: 'تصنيف خاطئ' },
  { value: 'already_sold', labelAr: 'تم بيعه أو تبادله بالفعل' },
  { value: 'other', labelAr: 'سبب آخر' },
];
