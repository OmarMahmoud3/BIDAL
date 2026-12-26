import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ error: "يرجى إدخال البريد الإلكتروني." })
    .trim()
    .min(1, "يرجى إدخال البريد الإلكتروني.")
    .max(254, "البريد الإلكتروني طويل جدًا.")
    .email("صيغة البريد الإلكتروني غير صحيحة.")
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ error: "يرجى إدخال كلمة المرور." })
    .min(1, "يرجى إدخال كلمة المرور.")
    .min(6, "كلمة المرور يجب ألا تقل عن 6 أحرف.")
    .max(128, "كلمة المرور طويلة جدًا."),
  next: z.string().max(512).optional(),
});

export type LoginFormValues = z.input<typeof loginSchema>;
export type ValidatedLoginInput = z.output<typeof loginSchema>;
