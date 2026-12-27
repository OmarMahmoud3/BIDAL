import { StatCardSkeleton, TableSkeleton } from "@/components/shared";

export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="جاري تحميل بيانات لوحة التحكم">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <TableSkeleton rows={6} columns={5} />
    </div>
  );
}
