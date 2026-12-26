import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";

export default function AdminLoginPlaceholderPage() {
  return (
    <Card className="w-full max-w-md">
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
          <ShieldCheck className="me-1 h-3.5 w-3.5" />
          بوابة المشرفين
        </Badge>
        <CardTitle className="text-xl">تسجيل دخول إدارة {SITE_CONFIG.nameAr}</CardTitle>
        <CardDescription>
          تم تجهيز مسار المصادقة وجلسات Supabase SSR فقط في هذه المرحلة. سيُنفّذ التحقق الفعلي من
          صلاحيات المشرفين على الخادم في المهمة الأمنية القادمة دون أي حسابات وهمية أو بيانات ثابتة.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button asChild variant="outline" className="w-full">
          <Link href="/">العودة إلى لوحة التأسيس</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
