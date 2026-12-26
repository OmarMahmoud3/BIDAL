"use client";

import { AlertCircle, CheckCircle2, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";

import { updateAdminSettingAction } from "../actions/settings.actions";
import type { ALLOWED_SETTING_KEYS } from "../schemas/settings.schema";
import type { AdminSettingCategory, AdminSettingItem } from "../types/settings.types";

export interface PlatformSettingsPanelProps {
  settings: ReadonlyArray<AdminSettingItem>;
  canManage: boolean;
}

const CATEGORY_LABELS: Record<AdminSettingCategory, string> = {
  platform: "المنصة",
  moderation: "الإشراف",
  notifications: "الإشعارات",
};

type SettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

export function PlatformSettingsPanel({ settings, canManage }: PlatformSettingsPanelProps) {
  const router = useRouter();

  const [draftValues, setDraftValues] = React.useState<Record<string, boolean | number | string>>(
    () => {
      const initial: Record<string, boolean | number | string> = {};
      for (const s of settings) {
        initial[s.key] = s.valueJson;
      }
      return initial;
    }
  );
  const [reason, setReason] = React.useState("");
  const [pendingKey, setPendingKey] = React.useState<AdminSettingItem | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  function requestSave(setting: AdminSettingItem) {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (reason.trim().length < 3) {
      setErrorMsg("يرجى إدخال سبب التعديل (3 أحرف على الأقل) قبل حفظ أي إعداد.");
      return;
    }
    setPendingKey(setting);
  }

  async function handleConfirmUpdate() {
    if (!pendingKey) return;
    setSaving(true);
    setErrorMsg(null);

    try {
      const nextVal = draftValues[pendingKey.key];
      const normalizedVal =
        pendingKey.valueType === "integer"
          ? Number(nextVal)
          : pendingKey.valueType === "boolean"
            ? Boolean(nextVal)
            : String(nextVal ?? "").trim();

      const res = await updateAdminSettingAction({
        key: pendingKey.key as SettingKey,
        valueJson: normalizedVal,
        reason: reason.trim(),
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        setPendingKey(null);
        return;
      }

      setSuccessMsg(`تم تحديث الإعداد "${pendingKey.labelAr}" وتسجيله في سجل التدقيق.`);
      setReason("");
      setPendingKey(null);
      router.refresh();
    } catch {
      setErrorMsg("تعذر حفظ الإعداد الإداري حاليًا.");
      setPendingKey(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Settings className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>إعدادات المنصة والتشغيل الإداري</span>
        </CardTitle>
        <CardDescription>
          كل تعديل على إعدادات المنصة يتطلب سببًا واضحًا ويُسجَّل تلقائيًا في سجل التدقيق الإداري دون
          تخزين أي أسرار.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {canManage ? (
          <div className="space-y-1.5 rounded-lg border border-border bg-surface-subtle p-3.5">
            <label htmlFor="settings-reason" className="text-sm font-medium text-foreground">
              سبب التعديل (إلزامي قبل حفظ أي إعداد)
            </label>
            <Input
              id="settings-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: تفعيل وضع الصيانة المجدولة لمدة 15 دقيقة"
              maxLength={300}
            />
          </div>
        ) : null}

        {errorMsg ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {successMsg ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary-soft p-3 text-sm text-foreground"
            role="status"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        ) : null}

        <div className="divide-y divide-border">
          {settings.map((setting) => {
            const val = draftValues[setting.key] ?? setting.valueJson;
            return (
              <div
                key={setting.key}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">{setting.labelAr}</span>
                    <Badge variant="neutral">{CATEGORY_LABELS[setting.category]}</Badge>
                    <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-muted-foreground">
                      {setting.key}
                    </code>
                  </div>
                  <p className="text-xs text-muted-foreground">{setting.descriptionAr}</p>
                </div>

                <div className="flex items-center gap-2">
                  {setting.valueType === "boolean" ? (
                    <select
                      aria-label={setting.labelAr}
                      disabled={!canManage}
                      value={val ? "true" : "false"}
                      onChange={(e) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [setting.key]: e.target.value === "true",
                        }))
                      }
                      className="flex h-9 rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
                    >
                      <option value="true">مفعّل</option>
                      <option value="false">معطّل</option>
                    </select>
                  ) : setting.valueType === "integer" ? (
                    <Input
                      aria-label={setting.labelAr}
                      type="number"
                      disabled={!canManage}
                      value={String(val)}
                      onChange={(e) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [setting.key]: Number(e.target.value),
                        }))
                      }
                      className="w-24 text-center"
                    />
                  ) : (
                    <Input
                      aria-label={setting.labelAr}
                      disabled={!canManage}
                      value={String(val)}
                      onChange={(e) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [setting.key]: e.target.value,
                        }))
                      }
                      dir="ltr"
                      className="w-56 text-left"
                    />
                  )}

                  {canManage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => requestSave(setting)}
                    >
                      حفظ
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>

      <ConfirmDialog
        open={pendingKey !== null}
        onOpenChange={(open) => {
          if (!open) setPendingKey(null);
        }}
        title="تأكيد تحديث إعداد إداري"
        description={
          pendingKey
            ? `سيتم تحديث "${pendingKey.labelAr}" (${pendingKey.key}) إلى القيمة (${String(draftValues[pendingKey.key])}) وتوثيق التغيير في سجل التدقيق.`
            : ""
        }
        confirmLabel="تأكيد الحفظ"
        cancelLabel="إلغاء"
        loading={saving}
        onConfirm={handleConfirmUpdate}
      />
    </Card>
  );
}
