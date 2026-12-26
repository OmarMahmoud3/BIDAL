import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  audiencePreviewInputSchema,
  EGYPT_GOVERNORATES,
  getNotificationTemplate,
  isValidTemplateKey,
  isValidUuid,
  normalizeCampaignPagination,
  NOTIFICATION_TEMPLATES,
  sendNotificationCampaignInputSchema,
} from "../src/features/notifications/index.ts";
import {
  getNotificationCampaignDetailFromDb,
  listNotificationCampaignsFromDb,
  previewNotificationAudienceFromDb,
  sendNotificationCampaignInDb,
} from "../src/features/notifications/repositories/notifications.repository.ts";

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

// 1. Templates & bounds
await test("notification templates respect DB character limits (1..120 title, 1..240 body)", () => {
  assert.ok(NOTIFICATION_TEMPLATES.length >= 4);
  for (const tpl of NOTIFICATION_TEMPLATES) {
    assert.ok(isValidTemplateKey(tpl.key));
    assert.ok(tpl.defaultTitle.length <= 120);
    assert.ok(tpl.defaultBody.length <= 240);
  }
  assert.equal(getNotificationTemplate("maintenance_notice")?.key, "maintenance_notice");
  assert.equal(getNotificationTemplate("nonexistent"), null);
  assert.ok(EGYPT_GOVERNORATES.includes("القاهرة"));
});

// 2. Audience preview validation
await test("audiencePreviewInputSchema validates single_user, governorate, and all_active_users", () => {
  assert.equal(
    audiencePreviewInputSchema.safeParse({
      audienceType: "single_user",
      targetUserId: VALID_UUID,
    }).success,
    true
  );
  assert.equal(
    audiencePreviewInputSchema.safeParse({
      audienceType: "single_user",
      targetUserId: "not-a-uuid",
    }).success,
    false
  );
  assert.equal(
    audiencePreviewInputSchema.safeParse({
      audienceType: "governorate",
      targetGovernorate: "القاهرة",
    }).success,
    true
  );
  assert.equal(
    audiencePreviewInputSchema.safeParse({
      audienceType: "governorate",
      targetGovernorate: "",
    }).success,
    false
  );
  assert.equal(
    audiencePreviewInputSchema.safeParse({
      audienceType: "all_active_users",
    }).success,
    true
  );
});

// 3. Send payload validation
await test("sendNotificationCampaignInputSchema enforces title, body, and idempotency bounds", () => {
  assert.equal(
    sendNotificationCampaignInputSchema.safeParse({
      idempotencyKey: "adm-12345678",
      title: "تحديث مهم",
      body: "تفاصيل التحديث الإداري لتطبيق بدال.",
      audienceType: "governorate",
      targetGovernorate: "الجيزة",
      templateKey: "custom",
    }).success,
    true
  );
  assert.equal(
    sendNotificationCampaignInputSchema.safeParse({
      idempotencyKey: "short",
      title: "تحديث مهم",
      body: "تفاصيل التحديث الإداري.",
      audienceType: "all_active_users",
    }).success,
    false
  );
  assert.equal(
    sendNotificationCampaignInputSchema.safeParse({
      idempotencyKey: "adm-12345678",
      title: "أ".repeat(121),
      body: "نص صحيح للإشعار.",
      audienceType: "all_active_users",
    }).success,
    false
  );
  assert.equal(
    sendNotificationCampaignInputSchema.safeParse({
      idempotencyKey: "adm-12345678",
      title: "عنوان صحيح",
      body: "ب".repeat(241),
      audienceType: "all_active_users",
    }).success,
    false
  );
});

// 4. Pagination & UUID helpers
await test("pagination clamping and UUID validation behave safely", () => {
  assert.deepEqual(normalizeCampaignPagination({ page: -5, pageSize: 999 }), {
    page: 1,
    pageSize: 50,
  });
  assert.deepEqual(normalizeCampaignPagination({ page: Number.NaN, pageSize: 0 }), {
    page: 1,
    pageSize: 1,
  });
  assert.equal(isValidUuid(VALID_UUID), true);
  assert.equal(isValidUuid("bad-id"), false);
});

// 5. Repository RPC mapping (preview, send, deduplication, rate limit, forbidden mass broadcast)
await test("previewNotificationAudienceFromDb maps RPC counts cleanly", async () => {
  const mockClient = {
    async rpc(fnName, params) {
      assert.equal(fnName, "admin_preview_notification_audience");
      assert.equal(params.p_audience_type, "governorate");
      assert.equal(params.p_target_governorate, "القاهرة");
      return {
        data: {
          audience_type: "governorate",
          total_matching: 42,
          eligible_count: 39,
          opted_out_count: 3,
          max_allowed: 5000,
        },
        error: null,
      };
    },
  };
  const res = await previewNotificationAudienceFromDb(mockClient, {
    audienceType: "governorate",
    targetGovernorate: "القاهرة",
  });
  assert.deepEqual(res, {
    audienceType: "governorate",
    totalMatching: 42,
    eligibleCount: 39,
    optedOutCount: 3,
    maxAllowed: 5000,
  });
});

await test("sendNotificationCampaignInDb handles deduplicated response", async () => {
  const mockClient = {
    async rpc(fnName) {
      assert.equal(fnName, "admin_send_notification_campaign");
      return {
        data: {
          campaign_id: VALID_UUID,
          deduplicated: true,
          recipients_count: 1,
          created_at: "2026-12-26T20:00:00Z",
        },
        error: null,
      };
    },
  };
  const res = await sendNotificationCampaignInDb(mockClient, {
    idempotencyKey: "adm-dedup-0001",
    title: "عنوان",
    body: "نص تجريبي للإشعار",
    audienceType: "single_user",
    targetUserId: VALID_UUID,
    templateKey: "custom",
  });
  assert.equal(res.deduplicated, true);
  assert.equal(res.campaignId, VALID_UUID);
});

await test("sendNotificationCampaignInDb translates RATE_LIMIT_EXCEEDED and MASS_BROADCAST_FORBIDDEN", async () => {
  const rateLimitClient = {
    async rpc() {
      return {
        data: null,
        error: { code: "P0001", message: "RATE_LIMIT_EXCEEDED: limit reached" },
      };
    },
  };
  await assert.rejects(
    () =>
      sendNotificationCampaignInDb(rateLimitClient, {
        idempotencyKey: "adm-rate-0001",
        title: "عنوان",
        body: "نص تجريبي للإشعار",
        audienceType: "single_user",
        targetUserId: VALID_UUID,
      }),
    /الحد الأقصى لإرسال الإشعارات/
  );

  const forbiddenClient = {
    async rpc() {
      return {
        data: null,
        error: { code: "42501", message: "MASS_BROADCAST_FORBIDDEN: super_admin only" },
      };
    },
  };
  await assert.rejects(
    () =>
      sendNotificationCampaignInDb(forbiddenClient, {
        idempotencyKey: "adm-mass-0001",
        title: "عنوان",
        body: "نص تجريبي للإشعار",
        audienceType: "all_active_users",
      }),
    /Super Admin/
  );
});

await test("listNotificationCampaignsFromDb and getNotificationCampaignDetailFromDb parse stats", async () => {
  const listClient = {
    async rpc() {
      return {
        data: {
          items: [
            {
              id: VALID_UUID,
              title: "حملة تجريبية",
              template_key: "policy_reminder",
              audience_type: "governorate",
              target_governorate: "القاهرة",
              target_user_id: null,
              sender_role: "super_admin",
              eligible_recipients_count: 10,
              pending_count: 2,
              sent_count: 7,
              skipped_count: 1,
              failed_count: 0,
              read_count: 4,
              created_at: "2026-12-26T20:00:00Z",
            },
          ],
          total: 1,
          page: 1,
          page_size: 20,
        },
        error: null,
      };
    },
  };
  const list = await listNotificationCampaignsFromDb(listClient, 1, 20);
  assert.equal(list.total, 1);
  assert.equal(list.items[0]?.sentCount, 7);

  const detailClient = {
    async rpc() {
      return {
        data: {
          id: VALID_UUID,
          title: "حملة تجريبية",
          body: "نص الحملة",
          template_key: "policy_reminder",
          audience_type: "governorate",
          target_user_id: null,
          target_governorate: "القاهرة",
          sender_role: "super_admin",
          eligible_recipients_count: 10,
          created_at: "2026-12-26T20:00:00Z",
          delivery: { total: 10, pending: 2, sent: 7, skipped: 1, failed: 0, read: 4 },
          error_breakdown: [{ error_code: "DeviceNotRegistered", count: 1 }],
        },
        error: null,
      };
    },
  };
  const detail = await getNotificationCampaignDetailFromDb(detailClient, VALID_UUID);
  assert.equal(detail?.delivery.read, 4);
  assert.equal(detail?.errorBreakdown[0]?.errorCode, "DeviceNotRegistered");
});

// 6. Architectural & security boundaries
await test("notifications UI components have zero direct Supabase imports and zero inline styles", () => {
  const compDir = path.resolve("src/features/notifications/components");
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
      assert.ok(
        content.startsWith('"use client";'),
        `${file} uses <DataTable> and must be a Client Component`
      );
    }
  }
});

console.log(`\nALL ${passed} NOTIFICATIONS MODULE TESTS PASSED`);
