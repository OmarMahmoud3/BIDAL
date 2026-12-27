import { z } from "zod";

import { isValidUuid, UUID_PATTERN } from "@/lib/utils";

export { isValidUuid, UUID_PATTERN };

export const AUDIENCE_TYPE_SCHEMA = z.enum(["single_user", "governorate", "all_active_users"]);

export const TEMPLATE_KEY_SCHEMA = z.enum([
  "custom",
  "maintenance_notice",
  "policy_reminder",
  "safety_alert",
  "account_update",
]);

export const audiencePreviewInputSchema = z
  .object({
    audienceType: AUDIENCE_TYPE_SCHEMA,
    targetUserId: z.string().trim().optional().nullable(),
    targetGovernorate: z.string().trim().max(80).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.audienceType === "single_user") {
      if (!val.targetUserId || !isValidUuid(val.targetUserId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetUserId"],
          message: "يرجى إدخال معرّف مستخدم (UUID) صحيح.",
        });
      }
    }
    if (val.audienceType === "governorate") {
      if (!val.targetGovernorate || val.targetGovernorate.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetGovernorate"],
          message: "يرجى اختيار المحافظة المستهدفة.",
        });
      }
    }
  });

export type AudiencePreviewInput = z.infer<typeof audiencePreviewInputSchema>;

export const sendNotificationCampaignInputSchema = z
  .object({
    idempotencyKey: z
      .string()
      .trim()
      .min(8, "مفتاح منع التكرار غير صالح.")
      .max(80, "مفتاح منع التكرار طويل جدًا."),
    title: z
      .string()
      .trim()
      .min(3, "عنوان الإشعار يجب ألا يقل عن 3 أحرف.")
      .max(120, "عنوان الإشعار يجب ألا يتجاوز 120 حرفًا."),
    body: z
      .string()
      .trim()
      .min(5, "نص الإشعار يجب ألا يقل عن 5 أحرف.")
      .max(240, "نص الإشعار يجب ألا يتجاوز 240 حرفًا."),
    audienceType: AUDIENCE_TYPE_SCHEMA,
    targetUserId: z.string().trim().optional().nullable(),
    targetGovernorate: z.string().trim().max(80).optional().nullable(),
    templateKey: TEMPLATE_KEY_SCHEMA.optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.audienceType === "single_user") {
      if (!val.targetUserId || !isValidUuid(val.targetUserId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetUserId"],
          message: "يرجى إدخال معرّف مستخدم (UUID) صحيح.",
        });
      }
    }
    if (val.audienceType === "governorate") {
      if (!val.targetGovernorate || val.targetGovernorate.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetGovernorate"],
          message: "يرجى اختيار المحافظة المستهدفة.",
        });
      }
    }
  });

export type SendNotificationCampaignInput = z.infer<typeof sendNotificationCampaignInputSchema>;

export const deleteNotificationCampaignInputSchema = z.object({
  campaignId: z.string().trim().refine(isValidUuid, {
    message: "معرّف حملة الإشعارات غير صالح.",
  }),
  reason: z
    .string()
    .trim()
    .min(5, "يرجى كتابة سبب واضح للحذف (5 أحرف على الأقل).")
    .max(300, "سبب الحذف يجب ألا يتجاوز 300 حرف."),
});

export type DeleteNotificationCampaignInput = z.infer<typeof deleteNotificationCampaignInputSchema>;

export interface CampaignPaginationInput {
  page?: number;
  pageSize?: number;
}

export function normalizeCampaignPagination(input: CampaignPaginationInput): {
  page: number;
  pageSize: number;
} {
  const rawPage = Number.isFinite(input.page) ? Math.floor(input.page as number) : 1;
  const rawSize = Number.isFinite(input.pageSize) ? Math.floor(input.pageSize as number) : 20;
  return {
    page: Math.max(1, rawPage),
    pageSize: Math.min(50, Math.max(1, rawSize)),
  };
}
