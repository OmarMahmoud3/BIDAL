import { Check, Lock, Minus } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_LABELS,
  ADMIN_ROLES,
  ROLE_PERMISSIONS_MATRIX,
} from "@/features/auth";

export function PermissionsMatrixCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>مصفوفة الأدوار والصلاحيات (4 أدوار × 18 صلاحية)</span>
        </CardTitle>
        <CardDescription>
          تُفرض جميع الصلاحيات على الخادم وقاعدة البيانات (PostgreSQL RLS + RPC). صلاحية قراءة
          المحادثات الخاصة (<code>messages.read</code>) محجوبة تمامًا عن جميع الأدوار.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-right">
                <th className="px-3 py-2.5 font-semibold text-foreground">الصلاحية</th>
                {ADMIN_ROLES.map((role) => (
                  <th key={role} className="px-3 py-2.5 text-center font-semibold text-foreground">
                    {ADMIN_ROLE_LABELS[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ADMIN_PERMISSIONS.map((perm) => (
                <tr key={perm} className="hover:bg-surface-subtle/60">
                  <td className="px-3 py-2 font-mono text-xs text-foreground">{perm}</td>
                  {ADMIN_ROLES.map((role) => {
                    const granted = ROLE_PERMISSIONS_MATRIX[role].includes(perm);
                    return (
                      <td key={role} className="px-3 py-2 text-center">
                        {granted ? (
                          <span
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-success-soft text-success"
                            aria-label="ممنوحة"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <span
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-subtle text-muted-foreground"
                            aria-label="غير ممنوحة"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
