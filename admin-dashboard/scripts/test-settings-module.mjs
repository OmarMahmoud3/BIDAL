import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ALLOWED_SETTING_KEYS,
  normalizeAuditLogFilters,
  updateAdminSettingSchema,
} from "../src/features/settings/index.ts";
import {
  listAdminSettingsFromDb,
  listAdminUsersFromDb,
  listAuditLogsFromDb,
  updateAdminSettingInDb,
} from "../src/features/settings/repositories/settings.repository.ts";

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

// 1. Setting schema validation
await test("updateAdminSettingSchema validates allowlisted keys, types, and mandatory reason", () => {
  assert.equal(ALLOWED_SETTING_KEYS.length, 6);
  assert.equal(
    updateAdminSettingSchema.safeParse({
      key: "maintenance_mode",
      valueJson: true,
      reason: "صيانة مجدولة",
    }).success,
    true
  );
  assert.equal(
    updateAdminSettingSchema.safeParse({
      key: "unknown_secret_key",
      valueJson: "abc",
      reason: "سبب صحيح",
    }).success,
    false
  );
  assert.equal(
    updateAdminSettingSchema.safeParse({
      key: "maintenance_mode",
      valueJson: true,
      reason: "no",
    }).success,
    false
  );
});

// 2. Audit log filter normalization & pagination clamping
await test("normalizeAuditLogFilters clamps pagination (1..50) and trims empty filters", () => {
  assert.deepEqual(
    normalizeAuditLogFilters({
      action: "  ",
      entityType: "admin_setting",
      page: -3,
      pageSize: 500,
    }),
    {
      action: null,
      entityType: "admin_setting",
      actorRole: null,
      page: 1,
      pageSize: 50,
    }
  );
});

// 3. Repository parsing for admin users, audit logs, and settings
await test("settings repository parses RPC payloads cleanly", async () => {
  const mockClient = {
    async rpc(fnName) {
      if (fnName === "admin_list_admin_users") {
        return {
          data: {
            active_super_admins: 1,
            items: [
              {
                user_id: "11111111-1111-4111-8111-111111111111",
                full_name: "أحمد",
                role: "super_admin",
                is_active: true,
                created_by: null,
                created_at: "2026-12-26T10:00:00Z",
                updated_at: "2026-12-26T10:00:00Z",
                deactivated_at: null,
              },
            ],
          },
          error: null,
        };
      }
      if (fnName === "admin_list_audit_logs") {
        return {
          data: {
            total: 1,
            page: 1,
            page_size: 20,
            items: [
              {
                id: "22222222-2222-4222-8222-222222222222",
                actor_id: "11111111-1111-4111-8111-111111111111",
                actor_role: "super_admin",
                action: "setting.update",
                entity_type: "admin_setting",
                entity_id: null,
                reason: "تحديث إداري",
                metadata: { key: "maintenance_mode" },
                outcome: "success",
                created_at: "2026-12-26T12:00:00Z",
              },
            ],
          },
          error: null,
        };
      }
      if (fnName === "admin_list_settings") {
        return {
          data: [
            {
              key: "maintenance_mode",
              value_json: false,
              value_type: "boolean",
              category: "platform",
              label_ar: "وضع الصيانة",
              description_ar: "وصف",
              updated_by: null,
              updated_at: "2026-12-26T10:00:00Z",
            },
          ],
          error: null,
        };
      }
      return {
        data: {
          key: "maintenance_mode",
          value_json: true,
          value_type: "boolean",
          category: "platform",
          label_ar: "وضع الصيانة",
          description_ar: "وصف",
          updated_by: "11111111-1111-4111-8111-111111111111",
          updated_at: "2026-12-26T12:00:00Z",
        },
        error: null,
      };
    },
  };

  const admins = await listAdminUsersFromDb(mockClient);
  assert.equal(admins.activeSuperAdmins, 1);
  assert.equal(admins.items[0]?.role, "super_admin");

  const logs = await listAuditLogsFromDb(mockClient, normalizeAuditLogFilters({}));
  assert.equal(logs.total, 1);
  assert.equal(logs.items[0]?.outcome, "success");

  const settings = await listAdminSettingsFromDb(mockClient);
  assert.equal(settings[0]?.valueJson, false);

  const updated = await updateAdminSettingInDb(mockClient, {
    key: "maintenance_mode",
    valueJson: true,
    reason: "تفعيل الصيانة",
  });
  assert.equal(updated.valueJson, true);
});

// 4. UI security & architecture boundaries (zero Supabase, zero inline styles, zero audit delete/edit)
await test("settings UI components respect isolation and append-only audit log viewer", () => {
  const compDir = path.resolve("src/features/settings/components");
  for (const file of fs.readdirSync(compDir)) {
    const content = fs.readFileSync(path.join(compDir, file), "utf8");
    assert.equal(content.includes("@supabase"), false, `${file} must not import @supabase`);
    assert.equal(
      content.includes("createSupabase"),
      false,
      `${file} must not create Supabase client`
    );
    assert.equal(content.includes("style={{"), false, `${file} must not use inline styles`);
    if (content.includes("<DataTable")) {
      assert.ok(content.startsWith('"use client";'), `${file} uses <DataTable> and must be client`);
    }
  }

  const auditViewer = fs.readFileSync(path.join(compDir, "audit-logs-viewer.tsx"), "utf8");
  assert.equal(auditViewer.includes("DELETE"), false, "Audit viewer must not expose delete");
});

console.log(`\nALL ${passed} SETTINGS MODULE TESTS PASSED`);
