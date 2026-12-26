/**
 * BIDAL Admin Dashboard — Task 11 Transactions & Seller Ratings Verification
 * Tests calculations, filter/pagination clamping, permission enforcement,
 * and graceful handling of missing related records.
 *
 * Run from admin-dashboard/: node scripts/test-transactions-module.mjs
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
  const schemaMod = loadTsModule("src/features/transactions/schemas/transaction-filters.schema.ts");
  const helperMod = loadTsModule("src/features/transactions/utils/transaction-helpers.ts");
  const authTypesMod = loadTsModule("src/features/auth/types/auth.types.ts");

  // 1. Calculations & missing-record fallbacks
  assert.equal(helperMod.computeAverageRating([]), null);
  assert.equal(helperMod.computeAverageRating([5, 4, 5]), 4.7);
  assert.equal(helperMod.getMissingRecordFallback(null, "غير متاح"), "غير متاح");
  assert.equal(helperMod.getMissingRecordFallback("  ", "غير متاح"), "غير متاح");
  assert.equal(helperMod.getMissingRecordFallback("كتاب فيزياء", "غير متاح"), "كتاب فيزياء");
  console.log("PASS: 1. Rating average calculations and missing-record fallbacks verified");

  // 2. Filter & pagination clamping (rejects invented payment/refund statuses)
  const txF = schemaMod.normalizeTransactionListFilters({
    status: "refunded",
    type: "delivery",
    page: -2,
    pageSize: 500,
  });
  assert.equal(txF.status, "all");
  assert.equal(txF.type, "all");
  assert.equal(txF.page, 1);
  assert.equal(txF.pageSize, 50);

  const rF = schemaMod.normalizeRatingListFilters({
    minRating: 5,
    maxRating: 3,
    page: 0,
    pageSize: 100,
  });
  assert.equal(rF.minRating, 3);
  assert.equal(rF.maxRating, 3);
  assert.equal(rF.page, 1);
  assert.equal(rF.pageSize, 50);
  console.log(
    "PASS: 2. Unsupported payment/refund filters rejected; pagination & star bounds clamped"
  );

  // 3. Permission enforcement & missing related records
  let activePerms = ["overview.read", "analytics.read"]; // analyst
  const TX_UUID = "11111111-1111-4111-8111-111111111111";

  const serviceMod = loadTsModule("src/features/transactions/services/transactions.service.ts", {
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
        return { userId: "admin-1", role: "support", permissions: activePerms };
      },
    },
    "../repositories/transactions.repository": {
      async fetchAdminTransactionsList(filters) {
        return {
          ok: true,
          data: {
            items: [
              {
                id: TX_UUID,
                status: "completed",
                transactionType: "exchange",
                listingId: "22222222-2222-4222-8222-222222222222",
                listingTitle: null, // missing related listing
                listingStatus: null,
                sellerId: "33333333-3333-4333-8333-333333333333",
                sellerName: null, // missing related seller
                buyerId: "44444444-4444-4444-8444-444444444444",
                buyerName: "مشتري",
                hasRating: false,
                ratingValue: null,
                sellerConfirmedAt: "2026-12-26T10:00:00Z",
                completedAt: "2026-12-26T11:00:00Z",
                cancelledAt: null,
                createdAt: "2026-12-26T10:00:00Z",
              },
            ],
            total: 1,
            page: filters.page,
            pageSize: filters.pageSize,
            filters,
          },
        };
      },
      async fetchAdminTransactionDetail() {
        return { ok: true, data: null };
      },
      async fetchAdminSellerRatingsList(filters) {
        return {
          ok: true,
          data: {
            overall: { totalRatings: 0, averageRating: null, ratedSellersCount: 0 },
            summaries: [],
            items: [],
            total: 0,
            page: filters.page,
            pageSize: filters.pageSize,
            filters,
          },
        };
      },
    },
  });

  // Analyst denied both
  assert.equal((await serviceMod.listAdminTransactions()).code, "FORBIDDEN_MISSING_PERMISSION");
  assert.equal((await serviceMod.listAdminSellerRatings()).code, "FORBIDDEN_MISSING_PERMISSION");

  // Support allowed both; missing related records handled without throwing
  activePerms = ["transactions.read", "ratings.read"];
  const txList = await serviceMod.listAdminTransactions();
  assert.equal(txList.ok, true);
  assert.equal(txList.data.items[0].listingTitle, null);

  const badId = await serviceMod.getAdminTransactionDetail("bad-uuid");
  assert.equal(badId.ok, false);
  assert.equal(badId.code, "VALIDATION_ERROR");

  const missingTx = await serviceMod.getAdminTransactionDetail(TX_UUID);
  assert.equal(missingTx.ok, true);
  assert.equal(missingTx.data, null);

  const ratingsList = await serviceMod.listAdminSellerRatings();
  assert.equal(ratingsList.ok, true);
  console.log(
    "PASS: 3. Permission enforcement (transactions.read / ratings.read) and missing-record safety verified"
  );

  console.log("\nALL_TRANSACTIONS_MODULE_TESTS_PASSED");
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
