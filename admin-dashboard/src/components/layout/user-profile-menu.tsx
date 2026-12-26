"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ShieldCheck, UserCircle2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export function UserProfileMenu() {
  return (
    <DropdownMenu.Root dir="rtl">
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2 px-2.5"
          aria-label="قائمة حساب المشرف"
        >
          <UserCircle2 className="h-4 w-4 text-primary" />
          <span className="hidden sm:inline">حساب الإدارة</span>
        </Button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-xl border border-border bg-surface p-2 text-sm shadow-md"
        >
          <div className="space-y-0.5 px-2.5 py-2">
            <p className="font-semibold text-foreground">وضع التهيئة (Task 0)</p>
            <p className="text-xs text-muted-foreground">
              مصادقة المشرفين ستُفعّل عبر Supabase في المهمة الأمنية القادمة.
            </p>
          </div>

          <DropdownMenu.Separator className="my-1.5 h-px bg-border" />

          <DropdownMenu.Item asChild>
            <Link
              href="/login"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-foreground outline-none transition-colors hover:bg-surface-subtle"
            >
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span>مسار تسجيل دخول الإدارة</span>
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
