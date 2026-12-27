"use client";

import { ErrorState } from "@/components/shared";

interface DashboardErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Safe dashboard error boundary.
 * Never renders raw error stacks, database messages, or sensitive runtime details.
 */
export default function DashboardError({ error, reset }: DashboardErrorProps) {
  const reference = error.digest ? ` (مرجع: ${error.digest})` : "";

  return (
    <div className="py-10">
      <ErrorState
        title="حدث خطأ غير متوقع في لوحة التحكم"
        description={`تعذر إكمال عرض هذه الصفحة حاليًا${reference}. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.`}
        onRetry={reset}
      />
    </div>
  );
}
