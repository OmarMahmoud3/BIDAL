"use client";

import Image from "next/image";
import Link from "next/link";

import { Separator } from "@/components/ui/separator";
import { SITE_CONFIG } from "@/config/site";

import { SidebarNav } from "./sidebar-nav";

export function Sidebar() {
  return (
    <aside
      aria-label="الشريط الجانبي"
      className="hidden w-64 shrink-0 border-e border-border bg-surface lg:flex lg:flex-col"
    >
      <div className="flex h-16 items-center px-4">
        <Link href="/" className="flex items-center gap-3">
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
      </div>

      <Separator />
      <SidebarNav />
      <Separator />

      <div className="p-4 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">أساس الواجهة — Task 6</p>
        <p className="mt-0.5">المنطقة: {SITE_CONFIG.supabaseRegion}</p>
      </div>
    </aside>
  );
}
