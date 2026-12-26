"use client";

import { ArrowLeft, Bell } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Header entry point to the Administrative Notifications Management console.
 * Does not fabricate fake notifications.
 */
export function NotificationsEntry() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="الإشعارات الإدارية"
          className="relative"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="w-72">
        <DropdownMenuLabel>الإشعارات الإدارية</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="space-y-3 px-3 py-3 text-center">
          <p className="text-xs leading-relaxed text-muted-foreground">
            إدارة وإرسال الإشعارات الإدارية للمستخدمين ومتابعة حالة التوصيل وسجل الحملات.
          </p>
          <Button asChild size="sm" className="w-full">
            <Link href="/notifications">
              <span>فتح مركز الإشعارات</span>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
