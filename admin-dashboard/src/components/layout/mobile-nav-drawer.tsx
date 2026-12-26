"use client";

import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SITE_CONFIG } from "@/config/site";

import { SidebarNav } from "./sidebar-nav";

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function MobileNavDrawer({ open, onClose }: MobileNavDrawerProps) {
  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="قائمة التنقل المحمولة"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-e border-border bg-surface shadow-lg">
        <div className="flex h-16 items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-3" onClick={onClose}>
            <Image
              src="/branding/bidal-icon.png"
              alt={SITE_CONFIG.nameAr}
              width={36}
              height={36}
              className="rounded-lg"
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
            aria-label="إغلاق القائمة الجانبية"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <Separator />
        <SidebarNav onNavigate={onClose} />
        <Separator />

        <div className="p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">نظام الواجهة — Task 6</p>
          <p className="mt-0.5">المنطقة: {SITE_CONFIG.supabaseRegion}</p>
        </div>
      </aside>
    </div>
  );
}
