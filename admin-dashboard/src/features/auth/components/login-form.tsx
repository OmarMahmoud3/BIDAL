"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction } from "@/features/auth/actions/auth.actions";
import { loginSchema, type LoginFormValues } from "@/features/auth/schemas/login.schema";
import type { AuthNotice } from "@/features/auth/types/auth.types";
import { cn } from "@/lib/utils";

interface LoginFormProps {
  nextPath: string;
  initialNotice: AuthNotice | null;
  isConfigured: boolean;
}

const NOTICE_STYLES: Record<AuthNotice["variant"], string> = {
  info: "border-primary/25 bg-primary-soft/60 text-foreground",
  warning: "border-warning/35 bg-warning-soft text-foreground",
  error: "border-destructive/35 bg-destructive-soft text-destructive",
  success: "border-success/35 bg-success-soft text-foreground",
};

function NoticeIcon({ variant }: { variant: AuthNotice["variant"] }) {
  switch (variant) {
    case "warning":
      return <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />;
    case "error":
      return (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      );
    case "success":
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />;
    default:
      return <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />;
  }
}

export function LoginForm({ nextPath, initialNotice, isConfigured }: LoginFormProps) {
  const router = useRouter();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      next: nextPath,
    },
    mode: "onSubmit",
  });

  const isBusy = isPending || isSubmitting;

  const onSubmit = (values: LoginFormValues) => {
    setServerError(null);

    startTransition(async () => {
      const result = await loginAction({
        email: values.email,
        password: values.password,
        next: nextPath,
      });

      if (!result.ok) {
        if (result.fieldErrors?.email) {
          setError("email", { type: "server", message: result.fieldErrors.email });
        }
        if (result.fieldErrors?.password) {
          setError("password", { type: "server", message: result.fieldErrors.password });
        }
        setServerError(result.message);
        return;
      }

      router.replace(result.redirectTo);
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {initialNotice ? (
        <div
          role={initialNotice.variant === "error" ? "alert" : "status"}
          aria-live="polite"
          className={cn(
            "flex items-start gap-2.5 rounded-xl border p-3 text-sm",
            NOTICE_STYLES[initialNotice.variant]
          )}
        >
          <NoticeIcon variant={initialNotice.variant} />
          <div className="space-y-0.5">
            <p className="font-semibold">{initialNotice.title}</p>
            <p className="text-xs leading-relaxed opacity-90">{initialNotice.description}</p>
          </div>
        </div>
      ) : null}

      {serverError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive-soft p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed font-medium">{serverError}</p>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="admin-email">البريد الإلكتروني</Label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="admin-email"
            type="email"
            dir="ltr"
            autoComplete="email"
            inputMode="email"
            placeholder="admin@bidal.app"
            disabled={isBusy || !isConfigured}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "admin-email-error" : undefined}
            className="ps-9 text-left"
            {...register("email")}
          />
        </div>
        {errors.email?.message ? (
          <p id="admin-email-error" role="alert" className="text-xs font-medium text-destructive">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="admin-password">كلمة المرور</Label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="admin-password"
            type={showPassword ? "text" : "password"}
            dir="ltr"
            autoComplete="current-password"
            placeholder="••••••••"
            disabled={isBusy || !isConfigured}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "admin-password-error" : undefined}
            className="pe-10 ps-9 text-left"
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isBusy || !isConfigured}
            aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            aria-pressed={showPassword}
            className="absolute end-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {errors.password?.message ? (
          <p
            id="admin-password-error"
            role="alert"
            className="text-xs font-medium text-destructive"
          >
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={isBusy || !isConfigured}
        aria-busy={isBusy}
      >
        {isBusy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>جارٍ التحقق من بيانات الدخول...</span>
          </>
        ) : (
          <span>تسجيل الدخول</span>
        )}
      </Button>

      <p className="pt-1 text-center text-xs leading-relaxed text-muted-foreground">
        الوصول مقتصر على الحسابات المصرّح لها من فريق بِدَال فقط. لا يتوفر إنشاء حسابات مشرفين بشكل
        عام.
      </p>
    </form>
  );
}
