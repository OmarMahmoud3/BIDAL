import { z } from "zod";

import { ADMIN_ROLES } from "../domain/permissions";

export const manageAdminUserSchema = z.object({
  targetUserId: z.string().uuid("معرّف المستخدم غير صالح."),
  role: z.enum(ADMIN_ROLES, {
    error: "الدور الإداري المحدد غير صالح.",
  }),
  isActive: z.boolean({
    error: "حالة تفعيل المشرف مطلوبة.",
  }),
  reason: z
    .string({ error: "سبب التعديل مطلوب." })
    .trim()
    .min(3, "يجب توضيح سبب التعديل (3 أحرف على الأقل).")
    .max(500, "سبب التعديل يجب ألا يتجاوز 500 حرف."),
});

export type ManageAdminUserInput = z.input<typeof manageAdminUserSchema>;
export type ValidatedManageAdminUserInput = z.output<typeof manageAdminUserSchema>;
