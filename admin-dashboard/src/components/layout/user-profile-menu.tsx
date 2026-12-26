"use client";

import { ShieldCheck, UserCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ADMIN_ROLE_LABELS, LogoutButton, type AdminContext } from "@/features/auth";

interface UserProfileMenuProps {
  admin: AdminContext;
}

export function UserProfileMenu({ admin }: UserProfileMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-w-52 gap-2 px-2.5"
          aria-label="قائمة حساب المشرف"
        >
          <UserCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="hidden truncate sm:inline" dir="ltr">
            {admin.email || "حساب مشرف"}
          </span>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-64 p-2">
        <div className="space-y-1 px-2.5 py-2">
          <p className="truncate font-semibold text-foreground" dir="ltr">
            {admin.email || "حساب مشرف"}
          </p>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {ADMIN_ROLE_LABELS[admin.role]} • {admin.permissions.length} صلاحية
            </span>
          </div>
        </div>

        <DropdownMenuSeparator />

        <LogoutButton />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
