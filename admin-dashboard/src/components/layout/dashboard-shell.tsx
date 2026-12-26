"use client";

import * as React from "react";

import type { AdminContext } from "@/features/auth";

import { Header } from "./header";
import { MobileNavDrawer } from "./mobile-nav-drawer";
import { PageContainer } from "./page-container";
import { Sidebar } from "./sidebar";

interface DashboardShellProps {
  admin: AdminContext;
  children: React.ReactNode;
}

export function DashboardShell({ admin, children }: DashboardShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <MobileNavDrawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header admin={admin} onOpenSidebar={() => setMobileNavOpen(true)} />
        <PageContainer>{children}</PageContainer>
      </div>
    </div>
  );
}
