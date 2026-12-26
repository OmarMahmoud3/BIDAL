"use client";

import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Flag,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/config/i18n";
import { DASHBOARD_NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/types";

const NAV_ICONS: Record<NavItem["icon"], React.ComponentType<{ className?: string }>> = {
  "layout-dashboard": LayoutDashboard,
  users: Users,
  "book-open": BookOpen,
  flag: Flag,
  "arrow-left-right": ArrowLeftRight,
  bell: Bell,
  "bar-chart-3": BarChart3,
  settings: Settings,
};

interface SidebarNavProps {
  locale?: SupportedLocale;
  onNavigate?: () => void;
}

export function SidebarNav({ locale = DEFAULT_LOCALE, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="القائمة الرئيسية" className="flex-1 space-y-1 overflow-y-auto p-3">
      {DASHBOARD_NAV_ITEMS.map((item) => {
        const Icon = NAV_ICONS[item.icon];
        const isActive = pathname === item.href;
        const label = locale === "en" ? item.labelEn : item.labelAr;

        if (!item.ready) {
          return (
            <div
              key={item.key}
              aria-disabled="true"
              className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm text-muted-foreground/75"
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </span>
              <Badge variant="neutral" className="text-[10px]">
                {locale === "en" ? "Soon" : "قريبًا"}
              </Badge>
            </div>
          );
        }

        return (
          <Link
            key={item.key}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              isActive ? "bg-primary-soft text-primary" : "text-foreground hover:bg-surface-subtle"
            )}
          >
            <span className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
