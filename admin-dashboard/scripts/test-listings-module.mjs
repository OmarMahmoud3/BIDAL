/**
 * BIDAL Admin Dashboard — Task 9 Listings Management Module Verification
 * Tests search, filters, pagination, image URL safety, invalid listing IDs,
 * unauthorized moderation, concurrent modification handling, and empty results.
 *
 * Run from admin-dashboard/: node scripts/test-listings-module.mjs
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
    encodeURIComponent,
  });

  return mod.exports;
}

async function main() {
  const schemaMod = loadTsModule("src/features/listings/schemas/listing-moderation.schema.ts");
  const helperMod = loadTsModule("src/features/listings/utils/listing-helpers.ts");
  const authTypesMod = loadTsModule("src/features/auth/types/auth.types.ts");

  // 1. Search, category, status, and pagination normalization
  const f1 = schemaMod.normalizeListingListFilters({
    search: "  رياضيات  ",
    categoryId: "not-a-uuid",
    status: "invented_status",
    page: 0,
    pageSize: 250,
  });
  assert.equal(f1.search, "رياضيات");
  assert.equal(f1.categoryId, "");
  assert.equal(f1.status, "all");
  assert.equal(f1.page, 1);
  assert.equal(f1.pageSize, 50);

  const f2 = schemaMod.normalizeListingListFilters({
    categoryId: "11111111-1111-4111-8111-111111111111",
    status: "rejected",
    page: 2,
    pageSize: 10,
  });
  assert.equal(f2.categoryId, "11111111-1111-4111-8111-111111111111");
  assert.equal(f2.status, "rejected");
  console.log("PASS: 1. Listing search, category, status, and pagination normalization verified");

  // 2. Image URL builder (direct per-object URL only; rejects traversal & non-HTTPS)
  const validUrl = helperMod.buildListingImageUrl(
    "user-1/listing-1/photo 1.jpg",
    "https://crlskecxfavjcywlqspl.supabase.co"
  );
  assert.equal(
    validUrl,
    "https://crlskecxfavjcywlqspl.supabase.co/storage/v1/object/public/listing-images/user-1/listing-1/photo%201.jpg"
  );
  assert.equal(
    helperMod.buildListingImageUrl(
      "../secret/file.png",
      "https://crlskecxfavjcywlqspl.supabase.co"
    ),
    null
  );
  assert.equal(
    helperMod.buildListingImageUrl(
      "https://evil.com/a.jpg",
      "https://crlskecxfavjcywlqspl.supabase.co"
    ),
    null
  );
  assert.equal(helperMod.buildListingImageUrl("user-1/photo.jpg", "http://insecure.local"), null);
  console.log("PASS: 2. Image URL construction verified (direct object URLs, traversal blocked)");

  // 3. Service authorization, invalid listing IDs, empty results, and concurrent conflict handling
  const LISTING_UUID = "11111111-1111-4111-8111-111111111111";
  let activePerms = ["listings.read"]; // support agent
  let conflictMode = false;
  let repoModerateCalls = 0;

  const serviceMod = loadTsModule("src/features/listings/services/listings.service.ts", {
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
    "../repositories/listings.repository": {
      async fetchAdminListingsList(filters) {
        return {
          ok: true,
          data: {
            items: [],
            total: 0,
            page: filters.page,
            pageSize: filters.pageSize,
            filters,
            categories: [],
          },
        };
      },
      async fetchAdminListingDetail() {
        return { ok: true, data: null };
      },
      async moderateListingRecord(input) {
        repoModerateCalls += 1;
        if (conflictMode) {
          return {
            ok: false,
            error: {
              category: "conflict",
              code: "40001",
              status: 409,
              messageAr: "تم تعديل هذا الإعلان في عملية متزامنة أخرى.",
            },
          };
        }
        return {
          ok: true,
          data: {
            listingId: input.listingId,
            status: input.newStatus,
            updatedAt: "2026-12-26T15:00:00Z",
          },
        };
      },
    },
  });

  // Empty list works for support
  const emptyListRes = await serviceMod.listAdminListings({ search: "غير موجود" });
  assert.equal(emptyListRes.ok, true);
  assert.equal(emptyListRes.data.items.length, 0);

  // Invalid listing ID rejected before RPC
  const invalidIdRes = await serviceMod.getAdminListingDetail("not-a-valid-uuid");
  assert.equal(invalidIdRes.ok, false);
  assert.equal(invalidIdRes.code, "VALIDATION_ERROR");

  // Support denied moderation
  const unauthModRes = await serviceMod.moderateAdminListing({
    listingId: LISTING_UUID,
    newStatus: "rejected",
    reason: "Support attempting reject",
  });
  assert.equal(unauthModRes.ok, false);
  assert.equal(unauthModRes.code, "FORBIDDEN_MISSING_PERMISSION");
  assert.equal(repoModerateCalls, 0);

  // Moderator concurrent conflict handled cleanly
  activePerms = ["listings.read", "listings.moderate"];
  conflictMode = true;
  const conflictRes = await serviceMod.moderateAdminListing({
    listingId: LISTING_UUID,
    newStatus: "rejected",
    reason: "مخالفة شروط النشر",
    expectedUpdatedAt: "2026-12-26T14:00:00Z",
  });
  assert.equal(conflictRes.ok, false);
  assert.match(conflictRes.message, /متزامنة/);

  // Moderator valid moderation succeeds
  conflictMode = false;
  const okModRes = await serviceMod.moderateAdminListing({
    listingId: LISTING_UUID,
    newStatus: "archived",
    reason: "أرشفة الإعلان بناءً على المراجعة",
    expectedUpdatedAt: "2026-12-26T14:55:00Z",
  });
  assert.equal(okModRes.ok, true);
  assert.equal(okModRes.data.status, "archived");
  console.log(
    "PASS: 3. Invalid IDs, empty results, unauthorized moderation, concurrent conflict (40001), and valid moderation verified"
  );

  console.log("\nALL_LISTINGS_MODULE_TESTS_PASSED");
}

main().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
