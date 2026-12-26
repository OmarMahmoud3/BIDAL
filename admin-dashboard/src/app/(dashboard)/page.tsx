import { Database, Layers, Palette, ShieldCheck } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_CONFIG } from "@/config/site";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function OverviewPlaceholderPage() {
  const supabaseReady = isSupabaseConfigured();

  const foundationCards = [
    {
      title: "تكامل Supabase SSR",
      value: supabaseReady ? "مُعدّ محليًا" : "بانتظار .env.local",
      description: `المشروع المشترك: ${SITE_CONFIG.supabaseProjectRef} (${SITE_CONFIG.supabaseRegion})`,
      badgeVariant: supabaseReady ? ("success" as const) : ("warning" as const),
      icon: Database,
    },
    {
      title: "الأمان والمصادقة",
      value: "جاهز للتهيئة",
      description: "تُفعّل مصادقة المشرفين وصلاحيات الخادم في المهمة الأمنية القادمة.",
      badgeVariant: "default" as const,
      icon: ShieldCheck,
    },
    {
      title: "الهوية العربية RTL",
      value: "عربي • Light / Dark",
      description: "خط IBM Plex Sans Arabic ومتغيرات تصميم بِدَال للوضعين الفاتح والداكن.",
      badgeVariant: "success" as const,
      icon: Palette,
    },
    {
      title: "بنية الوحدات",
      value: "9 وحدات مهيأة",
      description: "هيكل Feature-Based مستقل عن تطبيق الموبايل دون تعديل قاعدة البيانات.",
      badgeVariant: "default" as const,
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="نظرة عامة"
        description="البيئة الأساسية للوحة تحكم بِدَال — جاهزة لبناء المصادقة ووحدات الإدارة في المهام التالية."
        breadcrumbs={[{ label: "بِدَال", href: "/" }, { label: "نظرة عامة" }]}
        actions={<Badge variant="default">Task 0 — التأسيس</Badge>}
      />

      <section aria-label="حالة التأسيس" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {foundationCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {card.title}
                </CardTitle>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-lg font-bold text-foreground">{card.value}</p>
                  <Badge variant={card.badgeVariant}>
                    {card.badgeVariant === "success"
                      ? "جاهز"
                      : card.badgeVariant === "warning"
                        ? "مطلوب إعداد"
                        : "مُهيّأ"}
                  </Badge>
                </div>
                <CardDescription className="text-xs leading-relaxed">
                  {card.description}
                </CardDescription>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <EmptyState
        title="لم تُفعّل وحدات الإدارة بعد"
        description="هذه المرحلة مخصصة لتأسيس البيئة والهيكل المعماري فقط. ستُضاف مصادقة المشرفين وإدارة المستخدمين والإعلانات والبلاغات والتحليلات في المهام التالية بعد الموافقة."
      />
    </div>
  );
}
