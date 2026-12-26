/**
 * BIDAL Admin Dashboard — Task 10 Reports & Content Moderation Verification
 * Tests state machine transitions, duplicate processing, unauthorized decisions,
 * missing report references, concurrent moderation (40001), and failure recovery.
 *
 * Run from admin-dashboard/: node scripts/test-reports-module.mjs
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
  const schemaMod = loadTsModule("src/features/reports/schemas/report-moderation.schema.ts");
  const authTypesMod = loadTsModule("src/features/auth/types/auth.types.ts");

  // 1. State machine transitions (valid & invalid / duplicate terminal transitions)
  assert.equal(schemaMod.canTransitionReportStatus("open", "reviewing"), true);
  assert.equal(schemaMod.canTransitionReportStatus("open", "resolved"), true);
  assert.equal(schemaMod.canTransitionReportStatus("open", "dismissed"), true);
  assert.equal(schemaMod.canTransitionReportStatus("reviewing", "resolved"), true);
  assert.equal(schemaMod.canTransitionReportStatus("reviewing", "dismissed"), true);
  assert.equal(schemaMod.canTransitionReportStatus("reviewing", "reviewing"), false);
  assert.equal(schemaMod.canTransitionReportStatus("resolved", "resolved"), false);
  assert.equal(schemaMod.canTransitionReportStatus("resolved", "dismissed"), false);
  assert.equal(schemaMod.canTransitionReportStatus("dismissed", "resolved"), false);
  console.log(
    "PASS: 1. Report moderation state machine enforces valid transitions and blocks terminal re-processing"
  );

  // 2. Validation rules (resolutionNote required for resolved/dismissed)
  const REPORT_UUID = "11111111-1111-4111-8111-111111111111";
  assert.equal(
    schemaMod.transitionReportSchema.safeParse({
      reportId: REPORT_UUID,
      newStatus: "resolved",
      resolutionNote: "",
    }).success,
    false
  );
  assert.equal(
    schemaMod.transitionReportSchema.safeParse({
      reportId: REPORT_UUID,
      newStatus: "reviewing",
    }).success,
    true
  );
  console.log("PASS: 2. Report resolution note validation enforced cleanly");

  // 3. Service authorization, missing report refs, concurrent conflict, and failure recovery
  let activePerms = ["reports.read"]; // support agent
  let repoMode = "ok";

  const serviceMod = loadTsModule("src/features/reports/services/reports.service.ts", {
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
        return { userId: "admin-1", role: "moderator", permissions: activePerms };
      },
    },
    "../repositories/reports.repository": {
      async fetchAdminReportsList(filters) {
        return {
          ok: true,
          data: { items: [], total: 0, page: filters.page, pageSize: filters.pageSize, filters },
        };
      },
      async fetchAdminReportDetail() {
        return { ok: true, data: null };
      },
      async transitionReportRecord(input) {
        if (repoMode === "conflict") {
          return {
            ok: false,
            error: {
              category: "conflict",
              code: "40001",
              status: 409,
              messageAr: "تم تحديث هذا البلاغ في عملية متزامنة أخرى.",
            },
          };
        }
        if (repoMode === "db_error") {
          return {
            ok: false,
            error: {
              category: "unknown",
              code: "500",
              status: 500,
              messageAr: "تعذر الاتصال بقاعدة البيانات.",
            },
          };
        }
        return {
          ok: true,
          data: {
            reportId: input.reportId,
            status: input.newStatus,
            priority: input.priority ?? "normal",
            resolutionNote: input.resolutionNote ?? null,
            reviewedAt: "2026-12-26T15:05:00Z",
            updatedAt: "2026-12-26T15:05:00Z",
          },
        };
      },
    },
  });

  // Invalid UUID & missing report ref
  const badIdRes = await serviceMod.getAdminReportDetail("bad-id");
  assert.equal(badIdRes.ok, false);
  assert.equal(badIdRes.code, "VALIDATION_ERROR");

  const missingRes = await serviceMod.getAdminReportDetail(REPORT_UUID);
  assert.equal(missingRes.ok, true);
  assert.equal(missingRes.data, null);

  // Support denied reports.resolve
  const supResolve = await serviceMod.transitionAdminReport({
    reportId: REPORT_UUID,
    newStatus: "resolved",
    resolutionNote: "Support unauthorized decision",
  });
  assert.equal(supResolve.ok, false);
  assert.equal(supResolve.code, "FORBIDDEN_MISSING_PERMISSION");

  // Moderator concurrent conflict + failure recovery
  activePerms = ["reports.read", "reports.resolve"];
  repoMode = "conflict";
  const conflictRes = await serviceMod.transitionAdminReport({
    reportId: REPORT_UUID,
    newStatus: "dismissed",
    resolutionNote: "إغلاق البلاغ",
    expectedUpdatedAt: "2026-12-26T15:00:00Z",
  });
  assert.equal(conflictRes.ok, false);
  assert.match(conflictRes.message, /متزامنة/);

  repoMode = "db_error";
  const failRes = await serviceMod.transitionAdminReport({
    reportId: REPORT_UUID,
    newStatus: "resolved",
    resolutionNote: "تمت المعالجة",
  });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.code, "OPERATION_FAILED");

  // Recovery retry succeeds
  repoMode = "ok";
  const recoveredRes = await serviceMod.transitionAdminReport({
    reportId: REPORT_UUID,
    newStatus: "resolved",
    resolutionNote: "تمت المعالجة بعد إعادة المحاولة",
    priority: "urgent",
  });
  assert.equal(recoveredRes.ok, true);
  assert.equal(recoveredRes.data.status, "resolved");
  console.log(
    "PASS: 3. Unauthorized decisions, missing refs, concurrent conflict (40001), and failure recovery verified"
  );

  console.log("\nALL_REPORTS_MODULE_TESTS_PASSED");
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
