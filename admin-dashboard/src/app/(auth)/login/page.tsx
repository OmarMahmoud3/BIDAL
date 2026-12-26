import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";
import { getAuthNotice, LoginForm, sanitizeRedirectPath } from "@/features/auth";
import { getVerifiedAdminContext } from "@/features/auth/services/authorization.service";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: `تسجيل الدخول | ${SITE_CONFIG.dashboardTitleAr}`,
  description: "بوابة تسجيل الدخول إلى لوحة تحكم بِدَال.",
};

interface LoginPageProps {
  searchParams: Promise<{
    next?: string | string[];
    reason?: string | string[];
  }>;
}

function getSingleParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

export default async function AdminLoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const safeNext = sanitizeRedirectPath(getSingleParam(params.next), "/");
  const rawReason = getSingleParam(params.reason);
  const configured = isSupabaseConfigured();

  // Only redirect away from /login if the user is a verified ACTIVE admin
  if (configured) {
    const adminContext = await getVerifiedAdminContext();
    if (adminContext) {
      redirect(safeNext);
    }
  }

  const notice = getAuthNotice(configured ? rawReason : "config_missing");

  return (
    <Card className="w-full border-border shadow-sm">
      <CardHeader className="items-center space-y-3 text-center">
        <Image
          src="/branding/bidal-icon.png"
          alt={SITE_CONFIG.nameAr}
          width={56}
          height={56}
          className="rounded-xl"
          priority
        />
        <Badge variant="default">
          <ShieldCheck className="me-1 h-3.5 w-3.5" aria-hidden="true" />
          بوابة المشرفين
        </Badge>
        <div className="space-y-1">
          <CardTitle className="text-xl font-bold">
            تسجيل الدخول إلى إدارة {SITE_CONFIG.nameAr}
          </CardTitle>
          <CardDescription>
            أدخل بريدك الإلكتروني وكلمة المرور للتحقق من هويتك وصلاحياتك الإدارية على الخادم.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <LoginForm nextPath={safeNext} initialNotice={notice} isConfigured={configured} />
      </CardContent>
    </Card>
  );
}
