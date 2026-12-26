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
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DASHBOARD_NAV_ITEMS } from "@/config/navigation";
import { SITE_CONFIG } from "@/config/site";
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

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();

  const navContent = (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-16 items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3" onClick={onClose}>
          <Image
            src="/branding/bidal-icon.png"
            alt={SITE_CONFIG.nameAr}
            width={36}
            height={36}
            className="rounded-lg"
            priority
          />
          <div className="flex flex-col">
            <span className="text-base font-bold leading-tight text-foreground">
              {SITE_CONFIG.nameAr}
            </span>
            <span className="text-[11px] text-muted-foreground">
              لوحة الإدارة • {SITE_CONFIG.nameEn}
            </span>
          </div>
        </Link>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="lg:hidden"
          aria-label="إغلاق القائمة الجانبية"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Separator />

      <nav aria-label="القائمة الرئيسية" className="flex-1 space-y-1 overflow-y-auto p-3">
        {DASHBOARD_NAV_ITEMS.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const isActive = pathname === item.href;

          if (!item.ready) {
            return (
              <div
                key={item.key}
                aria-disabled="true"
                className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm text-muted-foreground/75"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.labelAr}</span>
                </span>
                <Badge variant="neutral" className="text-[10px]">
                  قريبًا
                </Badge>
              </div>
            );
          }

          return (
            <Link
              key={item.key}
              href={item.href}
              onClick={onClose}
              className={cn(
                "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary-soft text-primary"
                  : "text-foreground hover:bg-surface-subtle"
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.labelAr}</span>
              </span>
            </Link>
          );
        })}
      </nav>

      <Separator />

      <div className="p-4 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">بيئة التأسيس — Task 0</p>
        <p className="mt-0.5">المنطقة: {SITE_CONFIG.supabaseRegion}</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent RTL sidebar */}
      <aside className="hidden w-64 shrink-0 border-e border-border lg:block">{navContent}</aside>

      {/* Tablet / Mobile slide-over drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="إغلاق الخلفية"
            onClick={onClose}
            className="fixed inset-0 bg-black/45"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-e border-border shadow-xl">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
