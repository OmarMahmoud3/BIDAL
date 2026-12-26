import * as React from "react";

import { cn } from "@/lib/utils";

export interface PageContainerProps {
  children: React.ReactNode;
  className?: string;
}

export function PageContainer({ children, className }: PageContainerProps) {
  return (
    <main className={cn("mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6 lg:p-8", className)}>
      {children}
    </main>
  );
}
