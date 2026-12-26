/**
 * BIDAL Admin Dashboard — Task 7 Overview & Analytics Verification
 * Tests empty datasets, date filter normalization/clamping, large datasets,
 * unauthorized access, and query failure handling.
 *
 * Run from admin-dashboard/: node scripts/test-overview-analytics.mjs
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
  const calcMod = loadTsModule("src/features/overview/utils/calculations.ts");

  // 1. Date filter normalization (inverted dates, >365 day clamp, invalid calendar dates)
  const inverted = calcMod.normalizeOverviewDateRange({ from: "2026-12-26", to: "2026-12-01" });
  assert.equal(inverted.fromDate, "2026-12-01");
  assert.equal(inverted.toDate, "2026-12-26");
  assert.equal(inverted.isFiltered, true);

  const clamped = calcMod.normalizeOverviewDateRange({ from: "2020-01-01", to: "2026-12-26" });
  assert.equal(clamped.fromDate, "2025-12-26");
  assert.equal(clamped.toDate, "2026-12-26");

  const invalid = calcMod.normalizeOverviewDateRange({ from: "2026-02-31", to: "not-a-date" });
  assert.equal(invalid.isFiltered, false);
  assert.equal(invalid.fromIso, null);
  assert.equal(invalid.toIso, null);
  console.log(
    "PASS: 1. Date range filter normalizes, swaps inverted ranges, clamps >365d, and ignores invalid dates"
  );

  // 2. Empty dataset calculations (zero division safety)
  const emptyRaw = {
    rangeFrom: "2026-11-26T00:00:00Z",
    rangeTo: "2026-12-26T23:59:59Z",
    canReadAudit: false,
    totals: {
      totalUsers: 0,
      newUsersInRange: 0,
      totalListings: 0,
      activeListings: 0,
      listingsInRange: 0,
      totalReports: 0,
      openReports: 0,
      totalTransactions: 0,
      transactionsInRange: 0,
      completedTransactions: 0,
      pendingTransactions: 0,
    },
    usersOverTime: [],
    listingsByCategory: [],
    listingsByStatus: [],
    transactionsByStatus: [],
    recentAdminActivity: [],
  };
  const emptyComputed = calcMod.computeOverviewAnalytics(emptyRaw, invalid);
  assert.equal(emptyComputed.activeListingRatePercent, 0);
  assert.equal(emptyComputed.transactionCompletionRatePercent, 0);
  assert.equal(emptyComputed.usersOverTime.length, 0);
  assert.equal(emptyComputed.listingsByCategory.length, 0);
  console.log("PASS: 2. Empty datasets handled cleanly with 0% rates and zero NaN values");

  // 3. Large dataset calculations (365 daily points + high volume totals)
  const largeSeries = Array.from({ length: 365 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i));
    return { date: d.toISOString().slice(0, 10), count: (i % 50) + 10 };
  });
  const largeComputed = calcMod.computeOverviewAnalytics(
    {
      ...emptyRaw,
      canReadAudit: true,
      totals: {
        totalUsers: 250000,
        newUsersInRange: 12450,
        totalListings: 100000,
        activeListings: 62500,
        listingsInRange: 8400,
        totalReports: 420,
        openReports: 19,
        totalTransactions: 40000,
        transactionsInRange: 3100,
        completedTransactions: 30000,
        pendingTransactions: 2500,
      },
      usersOverTime: largeSeries,
      listingsByCategory: [
        { categoryId: "c1", nameAr: "الكتب الخارجية", count: 60000 },
        { categoryId: "c2", nameAr: "الملازم", count: 40000 },
      ],
      listingsByStatus: [
        { status: "active", count: 62500 },
        { status: "sold", count: 37500 },
      ],
      transactionsByStatus: [
        { status: "completed", count: 30000 },
        { status: "pending_buyer_confirmation", count: 10000 },
      ],
      recentAdminActivity: [],
    },
    clamped
  );
  assert.equal(largeComputed.usersOverTime.length, 365);
  assert.equal(largeComputed.activeListingRatePercent, 62.5);
  assert.equal(largeComputed.transactionCompletionRatePercent, 75);
  assert.equal(largeComputed.listingsByCategory[0].sharePercent, 60);
  console.log(
    "PASS: 3. Large dataset (365-day series, 250k users, 100k listings) computed accurately"
  );

  // 4. Unauthorized access & query failure handling in overview.service.ts
  const authTypesMod = loadTsModule("src/features/auth/types/auth.types.ts");
  let mode = "unauthorized";

  const overviewServiceMod = loadTsModule("src/features/overview/services/overview.service.ts", {
    "@/features/auth": { AuthorizationError: authTypesMod.AuthorizationError },
    "@/features/auth/services/authorization.service": {
      async requirePermission(perm) {
        assert.equal(perm, "overview.read");
        if (mode === "unauthorized") {
          throw new authTypesMod.AuthorizationError("FORBIDDEN_NOT_ADMIN", "غير مصرح", 403);
        }
        return { userId: "sa-1", role: "super_admin", permissions: ["overview.read"] };
      },
    },
    "../repositories/overview.repository": {
      async fetchOverviewAnalyticsRaw() {
        if (mode === "query_failure") {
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
        return { ok: true, data: emptyRaw };
      },
    },
  });

  const unauthRes = await overviewServiceMod.getOverviewAnalytics();
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.code, "FORBIDDEN_NOT_ADMIN");

  mode = "query_failure";
  const failRes = await overviewServiceMod.getOverviewAnalytics();
  assert.equal(failRes.ok, false);
  assert.equal(failRes.code, "OPERATION_FAILED");

  mode = "ok";
  const okRes = await overviewServiceMod.getOverviewAnalytics({
    from: "2026-12-01",
    to: "2026-12-26",
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.appliedRange.fromDate, "2026-12-01");
  console.log("PASS: 4. Unauthorized access (403) and query failures handled gracefully");

  console.log("\nALL_OVERVIEW_ANALYTICS_TESTS_PASSED");
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
