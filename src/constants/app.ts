export const APP_CONFIG = {
  name: 'BIDAL',
  arabicName: 'بِدَال',
  tagline: 'تبادل الكتب والأدوات الدراسية بين طلاب مصر',
  locale: 'ar-EG',
  currencyCode: 'EGP',
  currencySymbol: 'ج.م',
  isRTLDefault: true,
} as const;

export const LISTING_MODES = {
  exchange: {
    id: 'exchange',
    labelAr: 'تبادل',
  },
  sale: {
    id: 'sale',
    labelAr: 'بيع',
  },
  gift: {
    id: 'gift',
    labelAr: 'إهداء',
  },
} as const;
