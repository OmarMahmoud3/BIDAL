import type { BadgeTone } from '@/components';

import type { EducationStage, ListingStatus } from './types';

export const AVATAR_LIMITS = {
  maxBytes: 2 * 1024 * 1024, // 2 MB — matches Supabase Storage avatars bucket limit
  maxMegabytesLabel: '2 ميجابايت',
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const;

export const EGYPT_GOVERNORATES = [
  'القاهرة',
  'الجيزة',
  'الإسكندرية',
  'القليوبية',
  'الشرقية',
  'الدقهلية',
  'الغربية',
  'المنوفية',
  'البحيرة',
  'كفر الشيخ',
  'دمياط',
  'بورسعيد',
  'الإسماعيلية',
  'السويس',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا',
  'الأقصر',
  'أسوان',
  'البحر الأحمر',
  'الوادي الجديد',
  'مطروح',
  'شمال سيناء',
  'جنوب سيناء',
] as const;

export const EDUCATION_STAGES: {
  value: EducationStage;
  labelAr: string;
}[] = [
  { value: 'secondary', labelAr: 'ثانوي' },
  { value: 'preparatory', labelAr: 'إعدادي' },
  { value: 'primary', labelAr: 'ابتدائي' },
  { value: 'university', labelAr: 'جامعي' },
  { value: 'other', labelAr: 'أخرى' },
];

export const EDUCATION_STAGE_LABELS: Record<EducationStage, string> = {
  primary: 'المرحلة الابتدائية',
  preparatory: 'المرحلة الإعدادية',
  secondary: 'المرحلة الثانوية',
  university: 'المرحلة الجامعية',
  other: 'أخرى',
};

export const LISTING_STATUS_META: Record<
  ListingStatus,
  { labelAr: string; tone: BadgeTone }
> = {
  active: { labelAr: 'نشط', tone: 'success' },
  paused: { labelAr: 'متوقف مؤقتًا', tone: 'warning' },
  draft: { labelAr: 'مسودة', tone: 'neutral' },
  reserved: { labelAr: 'محجوز', tone: 'warning' },
  sold: { labelAr: 'تم البيع', tone: 'primary' },
  completed: { labelAr: 'مكتمل', tone: 'primary' },
  archived: { labelAr: 'مؤرشف', tone: 'neutral' },
  rejected: { labelAr: 'مرفوض', tone: 'error' },
};
