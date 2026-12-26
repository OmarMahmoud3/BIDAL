import { APP_CONFIG } from '@/constants';

interface FormatEGPOptions {
  showFreeLabel?: boolean;
}

/**
 * Formats a numeric price in Egyptian Pounds (EGP / ج.م).
 */
export function formatEGP(
  amount: number | null | undefined,
  options: FormatEGPOptions = {}
): string {
  const { showFreeLabel = true } = options;

  if (amount == null || Number.isNaN(amount)) {
    return showFreeLabel ? 'مجانًا' : `0 ${APP_CONFIG.currencySymbol}`;
  }

  if (amount <= 0 && showFreeLabel) {
    return 'مجانًا';
  }

  const normalized = Number.isInteger(amount)
    ? amount.toString()
    : amount.toFixed(2);

  return `${normalized} ${APP_CONFIG.currencySymbol}`;
}
