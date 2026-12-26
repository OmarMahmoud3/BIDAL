import * as React from "react";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireAdmin } from "@/features/auth/services/authorization.service";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin({ redirectOnFailure: true });

  return <DashboardShell admin={admin}>{children}</DashboardShell>;
}
