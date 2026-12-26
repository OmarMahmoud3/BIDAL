"use client";

import { Menu } from "lucide-react";

import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { UserProfileMenu } from "./user-profile-menu";

export function Header({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur sm:px-6">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onOpenSidebar}
          className="lg:hidden"
          aria-label="فتح القائمة الجانبية"
        >
          <Menu className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">لوحة تحكم بِدَال</span>
          <Badge variant="default" className="hidden sm:inline-flex">
            تأسيس البيئة
          </Badge>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <ThemeToggle />
        <UserProfileMenu />
      </div>
    </header>
  );
}
