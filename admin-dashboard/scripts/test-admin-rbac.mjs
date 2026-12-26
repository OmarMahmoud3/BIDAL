/**
 * BIDAL Admin Dashboard — Task 5 RBAC & Server-Side Authorization Verification
 * Tests every role against every permission (4 roles x 18 permissions + messages.read),
 * unauthenticated requests, normal authenticated users, forged client-side role values,
 * direct unauthorized Server Action calls, and self-escalation prevention.
 *
 * Run from admin-dashboard/: node scripts/test-admin-rbac.mjs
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
    URL,
    URLSearchParams,
    atob,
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
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://crlskecxfavjcywlqspl.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key_only";

    const permsMod = loadTsModule("src/features/auth/domain/permissions.ts");
    assert.equal(permsMod.ADMIN_ROLES.length, 4);
    assert.equal(permsMod.ADMIN_PERMISSIONS.length, 18);
    assert.equal(permsMod.isAdminPermission("messages.read"), false);

    // Mutable server session state for testing all actors
    let currentSessionUser = null;
    let currentDbAdminRows = [];
    let rpcManageCalls = 0;
    let signOutCalls = 0;

    const sharedCache = new Map();
    const mocks = {
      "next/headers": {
        async cookies() {
          return { getAll: () => [] };
        },
      },
      "next/cache": {
        revalidatePath() {},
      },
      "next/navigation": {
        redirect(target) {
          const err = new Error(`NEXT_REDIRECT:${target}`);
          err.redirectTarget = target;
          throw err;
        },
      },
      "@/lib/supabase/session": {
        async getVerifiedServerUser() {
          return {
            ok: true,
            data: { configured: true, user: currentSessionUser },
          };
        },
        async signOutServerSessionLocal() {
          signOutCalls += 1;
          return { ok: true, data: null };
        },
      },
      "@/lib/supabase/server": {
        async createSupabaseServerClient() {
          return {
            async rpc(name, args) {
              if (name === "get_my_admin_context") {
                return { data: currentDbAdminRows, error: null };
              }
              if (name === "admin_manage_admin_user") {
                rpcManageCalls += 1;
                return {
                  data: [
                    {
                      user_id: args.p_target_user_id,
                      role: args.p_role,
                      is_active: args.p_is_active,
                      updated_at: "2026-12-26T14:30:00Z",
                    },
                  ],
                  error: null,
                };
              }
              throw new Error(`Unexpected RPC: ${name}`);
            },
          };
        },
      },
    };

    const authzMod = loadTsModule(
      "src/features/auth/services/authorization.service.ts",
      mocks,
      sharedCache
    );
    const actionsMod = loadTsModule(
      "src/features/auth/actions/admin-rbac.actions.ts",
      mocks,
      sharedCache
    );

    const TARGET_UUID = "11111111-1111-4111-8111-111111111111";
    const SELF_UUID = "22222222-2222-4222-8222-222222222222";

    // 1. Unauthenticated requests -> denied (401)
    currentSessionUser = null;
    currentDbAdminRows = [];
    await assert.rejects(
      () => authzMod.requireAuthenticatedUser(),
      (err) => err.code === "UNAUTHENTICATED" && err.httpStatus === 401
    );
    await assert.rejects(
      () => authzMod.requireAdmin(),
      (err) => err.code === "UNAUTHENTICATED" && err.httpStatus === 401
    );
    const unauthActionRes = await actionsMod.manageAdminUserAction({
      targetUserId: TARGET_UUID,
      role: "support",
      isActive: true,
      reason: "Unauthorized call",
    });
    assert.equal(unauthActionRes.ok, false);
    assert.equal(unauthActionRes.code, "UNAUTHENTICATED");
    console.log("PASS: 1. Unauthenticated requests and Server Actions denied (401)");

    // 2. Normal authenticated user WITH FORGED user_metadata.role = 'super_admin' -> denied (403)
    currentSessionUser = {
      id: SELF_UUID,
      email: "student@bidal.app",
      user_metadata: { role: "super_admin", is_admin: true },
      last_sign_in_at: "2026-12-26T14:00:00Z",
    };
    currentDbAdminRows = []; // PostgreSQL admin_users has no active record
    await assert.rejects(
      () => authzMod.requireAdmin(),
      (err) => err.code === "FORBIDDEN_NOT_ADMIN" && err.httpStatus === 403
    );
    // Redirect mode signs out locally and redirects to /login?reason=unauthorized
    await assert.rejects(
      () => authzMod.requireAdmin({ redirectOnFailure: true }),
      (err) => err.redirectTarget === "/login?reason=unauthorized"
    );
    assert.equal(signOutCalls, 1);

    const forgedActionRes = await actionsMod.manageAdminUserAction({
      targetUserId: TARGET_UUID,
      role: "super_admin",
      isActive: true,
      reason: "Forged metadata attack",
    });
    assert.equal(forgedActionRes.ok, false);
    assert.equal(forgedActionRes.code, "FORBIDDEN_NOT_ADMIN");
    assert.equal(rpcManageCalls, 0);
    console.log(
      "PASS: 2. Normal authenticated user with forged user_metadata.role='super_admin' denied (403)"
    );

    // 3. Test EVERY role against EVERY permission (4 roles x 18 permissions = 72 assertions + messages.read)
    let matrixChecks = 0;
    for (const role of permsMod.ADMIN_ROLES) {
      const allowedPerms = permsMod.ROLE_PERMISSIONS_MATRIX[role];
      currentSessionUser = {
        id: SELF_UUID,
        email: `${role}@bidal.app`,
        last_sign_in_at: "2026-12-26T14:00:00Z",
      };
      // Include injected "messages.read" from a hypothetical bug to confirm defense-in-depth filter strips it
      currentDbAdminRows = [
        {
          user_id: SELF_UUID,
          role,
          is_active: true,
          permissions: [...allowedPerms, "messages.read"],
        },
      ];

      const ctx = await authzMod.requireAdmin();
      assert.equal(ctx.role, role);
      assert.equal(ctx.permissions.includes("messages.read"), false);

      for (const perm of permsMod.ADMIN_PERMISSIONS) {
        const shouldAllow = allowedPerms.includes(perm);
        if (shouldAllow) {
          const granted = await authzMod.requirePermission(perm);
          assert.equal(granted.role, role);
        } else {
          await assert.rejects(
            () => authzMod.requirePermission(perm),
            (err) => err.code === "FORBIDDEN_MISSING_PERMISSION" && err.httpStatus === 403
          );
        }
        matrixChecks += 1;
      }

      // Empty requireAnyPermission denies by default
      await assert.rejects(
        () => authzMod.requireAnyPermission([]),
        (err) => err.code === "FORBIDDEN_MISSING_PERMISSION"
      );

      // Non-super_admin cannot call manageAdminUserAction
      if (role !== "super_admin") {
        const deniedRes = await actionsMod.manageAdminUserAction({
          targetUserId: TARGET_UUID,
          role: "support",
          isActive: true,
          reason: `${role} attempting escalation`,
        });
        assert.equal(deniedRes.ok, false);
        assert.equal(deniedRes.code, "FORBIDDEN_MISSING_PERMISSION");
      }
    }
    assert.equal(matrixChecks, 72);
    assert.equal(rpcManageCalls, 0);
    console.log(
      `PASS: 3. Full 4-role x 18-permission matrix verified (${matrixChecks} assertions) + messages.read stripped`
    );

    // 4. Super Admin: self-modification blocked, valid target mutation succeeds
    currentSessionUser = {
      id: SELF_UUID,
      email: "super@bidal.app",
      last_sign_in_at: "2026-12-26T14:00:00Z",
    };
    currentDbAdminRows = [
      {
        user_id: SELF_UUID,
        role: "super_admin",
        is_active: true,
        permissions: [...permsMod.ROLE_PERMISSIONS_MATRIX.super_admin],
      },
    ];

    const selfModRes = await actionsMod.manageAdminUserAction({
      targetUserId: SELF_UUID,
      role: "moderator",
      isActive: false,
      reason: "Attempted self-modification",
    });
    assert.equal(selfModRes.ok, false);
    assert.equal(selfModRes.code, "FORBIDDEN_MISSING_PERMISSION");
    assert.equal(rpcManageCalls, 0);

    const validManageRes = await actionsMod.manageAdminUserAction({
      targetUserId: TARGET_UUID,
      role: "moderator",
      isActive: true,
      reason: "Assign verified moderator role",
    });
    assert.equal(validManageRes.ok, true);
    assert.equal(validManageRes.data.role, "moderator");
    assert.equal(rpcManageCalls, 1);
    console.log(
      "PASS: 4. Super Admin self-modification blocked; valid target assignment invokes audited RPC"
    );

    console.log("\nALL_ADMIN_RBAC_TESTS_PASSED");
  } finally {
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    if (origKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
  }
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
