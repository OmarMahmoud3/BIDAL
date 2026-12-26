import type { NotificationTemplate, NotificationTemplateKey } from "../types/notification.types";

/**
 * Reusable administrative notification templates.
 * All defaults strictly respect DB bounds (title: 1..120 chars, body: 1..240 chars)
 * and never embed private user data or conversation excerpts.
 */
export const NOTIFICATION_TEMPLATES: readonly NotificationTemplate[] = [
  {
    key: "custom",
    labelAr: "رسالة مخصصة",
    descriptionAr: "كتابة عنوان ونص إشعار إداري مخصص بالكامل.",
    defaultTitle: "",
    defaultBody: "",
  },
  {
    key: "maintenance_notice",
    labelAr: "تنبيه صيانة مجدولة",
    descriptionAr: "إبلاغ المستخدمين بنافذة صيانة قصيرة لتحسين الأداء.",
    defaultTitle: "تحديث وصيانة مجدولة لتطبيق بِدَال",
    defaultBody:
      "سيخضع التطبيق لصيانة قصيرة لتحسين سرعة الخدمة واستقرارها. نشكركم على تفهمكم وتعاونكم.",
  },
  {
    key: "policy_reminder",
    labelAr: "تذكير بقواعد النشر والتبادل",
    descriptionAr: "تذكير عام بإرشادات نشر الكتب والأدوات الدراسية.",
    defaultTitle: "تذكير بإرشادات النشر على بِدَال",
    defaultBody:
      "يرجى التأكد من وضوح صور الكتب وتحديد الحالة والسعر بدقة للحفاظ على تجربة موثوقة لجميع الطلاب.",
  },
  {
    key: "safety_alert",
    labelAr: "تنبيه أمان وحماية",
    descriptionAr: "إرشاد الطلاب للتواصل داخل التطبيق وتجنب مشاركة البيانات الحساسة.",
    defaultTitle: "نصيحة أمان لمستخدمي بِدَال",
    defaultBody:
      "ننصح بإتمام التواصل داخل محادثات بِدَال وعدم مشاركة بيانات شخصية حساسة أو تحويلات مالية مسبقة.",
  },
  {
    key: "account_update",
    labelAr: "تحديث مهم على الحساب",
    descriptionAr: "إشعار موجه لمستخدم محدد بخصوص حالة حسابه أو مراجعة طلب.",
    defaultTitle: "تحديث إداري بخصوص حسابك",
    defaultBody:
      "تم تحديث حالة طلبك أو مراجعة حسابك من قِبل فريق إدارة بِدَال. يمكنك مراجعة التفاصيل داخل التطبيق.",
  },
] as const;

export const EGYPT_GOVERNORATES: readonly string[] = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الشرقية",
  "الدقهلية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "الوادي الجديد",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
] as const;

export function getNotificationTemplate(
  key: string | null | undefined
): NotificationTemplate | null {
  if (!key) return null;
  return NOTIFICATION_TEMPLATES.find((tpl) => tpl.key === key) ?? null;
}

export function isValidTemplateKey(key: string): key is NotificationTemplateKey {
  return NOTIFICATION_TEMPLATES.some((tpl) => tpl.key === key);
}
