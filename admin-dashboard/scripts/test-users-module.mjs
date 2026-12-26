/**
 * BIDAL Admin Dashboard — Task 8 User Management Module Verification
 * Tests search/filter normalization, pagination clamping, read vs suspend RBAC separation,
 * self-moderation prevention, validation, and suspend/restore flows.
 *
 * Run from admin-dashboard/: node scripts/test-users-module.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const localRequire = createRequire(import.meta.url);
const ts = localRequire("typescript");

function resolveTsFile(fromRelPath, specifier) {
  let candidate;
  if (specifier.startsWith("@/")) {
    candidate = path.join("src", specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    candidate = path.join(path.dirname(fromRelPath), specifier);
  } else {
    return null;
  }

  for (const suffix of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const full = path.join(ROOT, candidate + suffix);
    if (fs.existsSync(full)) {
      return candidate + suffix;
    }
  }
  return null;
}

function loadTsModule(relPath, mocks = {}, cache = new Map()) {
  const norm = relPath.replace(/\\/g, "/");
  if (cache.has(norm)) return cache.get(norm);

  const fullPath = path.join(ROOT, norm);
  const source = fs.readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  cache.set(norm, mod.exports);

  const customRequire = (id) => {
    if (id in mocks) return mocks[id];
    const resolved = resolveTsFile(norm, id);
    if (resolved) {
      return loadTsModule(resolved, mocks, cache);
    }
    return localRequire(id);
  };

  vm.runInNewContext(transpiled, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    process,
    Buffer,
    console,
    Date,
    Math,
    Number,
    JSON,
    Error,
    Object,
    Array,
    Promise,
    Set,
    Map,
  });

  return mod.exports;
}

async function main() {
  const schemaMod = loadTsModule("src/features/users/schemas/user-moderation.schema.ts");
  const authTypesMod = loadTsModule("src/features/auth/types/auth.types.ts");

  // 1. Filter & pagination normalization
  const f1 = schemaMod.normalizeUserListFilters({
    search: "  أحمد  ",
    status: "invalid_status",
    governorate: "القاهرة",
    page: -5,
    pageSize: 999,
  });
  assert.equal(f1.search, "أحمد");
  assert.equal(f1.status, "all");
  assert.equal(f1.governorate, "القاهرة");
  assert.equal(f1.page, 1);
  assert.equal(f1.pageSize, 50);
  assert.equal(schemaMod.isValidUserUuid("not-a-uuid"), false);
  assert.equal(schemaMod.isValidUserUuid("11111111-1111-4111-8111-111111111111"), true);
  console.log(
    "PASS: 1. Filter normalization, pagination clamping (1..50), and UUID validation verified"
  );

  // 2. Service authorization separation: support (users.read only) vs moderator (users.read + users.suspend)
  const SELF_ID = "22222222-2222-4222-8222-222222222222";
  const TARGET_ID = "11111111-1111-4111-8111-111111111111";
  let activePerms = ["users.read"]; // support agent
  let repoUpdateCalls = 0;

  const usersServiceMod = loadTsModule("src/features/users/services/users.service.ts", {
    "@/features/auth": { AuthorizationError: authTypesMod.AuthorizationError },
    "@/features/auth/services/authorization.service": {
      async requirePermission(perm) {
        if (!activePerms.includes(perm)) {
          throw new authTypesMod.AuthorizationError(
            "FORBIDDEN_MISSING_PERMISSION",
            "لا تملك الصلاحية المطلوبة.",
            403
          );
        }
        return { userId: SELF_ID, role: "support", permissions: activePerms };
      },
    },
    "../repositories/users.repository": {
      async fetchAdminUsersList(filters) {
        return {
          ok: true,
          data: { items: [], total: 0, page: filters.page, pageSize: filters.pageSize, filters },
        };
      },
      async fetchAdminUserDetail(userId) {
        return { ok: true, data: { id: userId, fullName: "طالب تجريبي", accountStatus: "active" } };
      },
      async updateUserAccountStatus(input) {
        repoUpdateCalls += 1;
        return {
          ok: true,
          data: {
            userId: input.targetUserId,
            accountStatus: input.status,
            suspendedAt: input.status === "active" ? null : "2026-12-26T14:50:00Z",
            suspensionReason: input.status === "active" ? null : input.reason,
            updatedAt: "2026-12-26T14:50:00Z",
          },
        };
      },
    },
  });

  // Support can list & view details
  const supList = await usersServiceMod.listAdminUsers({ search: "أحمد", page: 1, pageSize: 20 });
  assert.equal(supList.ok, true);
  const supDetail = await usersServiceMod.getAdminUserDetail(TARGET_ID);
  assert.equal(supDetail.ok, true);

  // Support CANNOT suspend or ban
  const supSuspend = await usersServiceMod.moderateUserAccountStatus({
    targetUserId: TARGET_ID,
    status: "suspended",
    reason: "Support attempting suspension",
  });
  assert.equal(supSuspend.ok, false);
  assert.equal(supSuspend.code, "FORBIDDEN_MISSING_PERMISSION");
  assert.equal(repoUpdateCalls, 0);
  console.log("PASS: 2. Support agent allowed users.read and strictly denied users.suspend (403)");

  // 3. Moderator validation, self-suspension guard, and suspend -> restore flow
  activePerms = ["users.read", "users.suspend"];

  const shortReason = await usersServiceMod.moderateUserAccountStatus({
    targetUserId: TARGET_ID,
    status: "suspended",
    reason: "ab",
  });
  assert.equal(shortReason.ok, false);
  assert.equal(shortReason.code, "VALIDATION_ERROR");

  const selfSuspend = await usersServiceMod.moderateUserAccountStatus({
    targetUserId: SELF_ID,
    status: "banned",
    reason: "Self ban attempt",
  });
  assert.equal(selfSuspend.ok, false);
  assert.equal(selfSuspend.code, "FORBIDDEN_MISSING_PERMISSION");

  const validSuspend = await usersServiceMod.moderateUserAccountStatus({
    targetUserId: TARGET_ID,
    status: "suspended",
    reason: "مخالفة قواعد الإعلانات",
  });
  assert.equal(validSuspend.ok, true);
  assert.equal(validSuspend.data.accountStatus, "suspended");

  const validRestore = await usersServiceMod.moderateUserAccountStatus({
    targetUserId: TARGET_ID,
    status: "active",
    reason: "استعادة الحساب بعد المراجعة",
  });
  assert.equal(validRestore.ok, true);
  assert.equal(validRestore.data.accountStatus, "active");
  assert.equal(validRestore.data.suspensionReason, null);
  assert.equal(repoUpdateCalls, 2);
  console.log(
    "PASS: 3. Moderator reason validation, self-moderation block, suspend & restore verified"
  );

  // 4. Analyst denied users.read
  activePerms = ["overview.read", "analytics.read"];
  const anaList = await usersServiceMod.listAdminUsers();
  assert.equal(anaList.ok, false);
  assert.equal(anaList.code, "FORBIDDEN_MISSING_PERMISSION");
  console.log("PASS: 4. Analyst denied users.read (403)");

  console.log("\nALL_USERS_MODULE_TESTS_PASSED");
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
