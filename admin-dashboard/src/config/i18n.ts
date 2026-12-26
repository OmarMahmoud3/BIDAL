export type SupportedLocale = "ar" | "en";
export type TextDirection = "rtl" | "ltr";

export const DEFAULT_LOCALE: SupportedLocale = "ar";
export const DEFAULT_DIRECTION: TextDirection = "rtl";

export function getDirectionForLocale(locale: SupportedLocale): TextDirection {
  return locale === "ar" ? "rtl" : "ltr";
}

export function isRtlLocale(locale: SupportedLocale): boolean {
  return getDirectionForLocale(locale) === "rtl";
}
