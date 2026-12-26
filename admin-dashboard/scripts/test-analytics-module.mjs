import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildAnalyticsExportCsv,
  buildCsvDocument,
  calculateSharePercent,
  computeComparisonDelta,
  escapeCsvCell,
  normalizeAnalyticsDateRange,
  transformAdvancedAnalytics,
} from "../src/features/analytics/index.ts";
import { fetchAdvancedAnalyticsFromDb } from "../src/features/analytics/repositories/analytics.repository.ts";

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

// 1. Date boundaries & timezone normalization
await test("date boundaries swap inverted ranges, clamp >365d, and reject invalid dates", () => {
  const swapped = normalizeAnalyticsDateRange({ from: "2026-06-20", to: "2026-06-01" });
  assert.equal(swapped.fromDate, "2026-06-01");
  assert.equal(swapped.toDate, "2026-06-20");
  assert.equal(swapped.fromIso, "2026-06-01T00:00:00.000Z");
  assert.equal(swapped.toIso, "2026-06-20T23:59:59.999Z");

  const clamped = normalizeAnalyticsDateRange({ from: "2020-01-01", to: "2026-06-01" });
  assert.equal(clamped.fromDate, "2025-06-01");
  assert.equal(clamped.toDate, "2026-06-01");

  // Guard against calendar rollover like 2026-02-31
  const invalid = normalizeAnalyticsDateRange({ from: "2026-02-31", to: "not-a-date" });
  assert.equal(invalid.isFiltered, false);
  assert.equal(invalid.fromIso, null);
  assert.equal(invalid.toIso, null);
});

// 2. Statistically meaningful comparison deltas
await test("comparison delta avoids Infinity when previous period is 0", () => {
  const zeroPrev = computeComparisonDelta(15, 0);
  assert.equal(zeroPrev.deltaPercent, null);
  assert.equal(zeroPrev.direction, "neutral");

  const zeroBoth = computeComparisonDelta(0, 0);
  assert.equal(zeroBoth.deltaPercent, 0);

  const up = computeComparisonDelta(150, 100);
  assert.equal(up.deltaPercent, 50);
  assert.equal(up.direction, "up");

  const down = computeComparisonDelta(75, 100);
  assert.equal(down.deltaPercent, -25);
  assert.equal(down.direction, "down");

  assert.equal(calculateSharePercent(0, 0), 0);
});

// 3. Empty datasets
await test("empty analytics dataset transforms cleanly with zero NaN values", () => {
  const emptyRaw = {
    range: {
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-31T23:59:59Z",
      prevFrom: "2025-12-01T00:00:00Z",
      prevTo: "2026-01-01T00:00:00Z",
    },
    summary: {
      totalUsers: 0,
      usersBeforeRange: 0,
      newUsers: 0,
      prevNewUsers: 0,
      newListings: 0,
      prevNewListings: 0,
      activeListings: 0,
      transactionsCreated: 0,
      prevTransactionsCreated: 0,
      transactionsCompleted: 0,
      prevTransactionsCompleted: 0,
      reportsCreated: 0,
      prevReportsCreated: 0,
      openReportsNow: 0,
    },
    userRegistrationsDaily: [],
    listingsCreatedDaily: [],
    listingsByCategory: [],
    listingsByMode: [],
    transactionsDaily: [],
    transactionsByType: [],
    reportsDaily: [],
    reportsByStatus: [],
    reportsByReason: [],
    moderationPerformance: {
      reviewedInRange: 0,
      resolvedInRange: 0,
      dismissedInRange: 0,
      openBacklog: 0,
      avgResolutionHours: null,
      medianResolutionHours: null,
    },
  };

  const view = transformAdvancedAnalytics(emptyRaw, normalizeAnalyticsDateRange({}));
  assert.equal(view.summary.transactionCompletionRatePercent, 0);
  assert.equal(view.moderationPerformance.resolutionSharePercent, 0);
  assert.equal(view.moderationPerformance.avgResolutionHours, null);
  assert.equal(view.userGrowthSeries.length, 0);
});

// 4. Large dataset (365 days, 200k users)
await test("large 365-day dataset computes cumulative user growth accurately", () => {
  const daily = Array.from({ length: 365 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10),
    count: 100,
  }));

  const raw = {
    range: {
      from: "2025-01-01T00:00:00Z",
      to: "2025-12-31T23:59:59Z",
      prevFrom: "2024-01-01T00:00:00Z",
      prevTo: "2025-01-01T00:00:00Z",
    },
    summary: {
      totalUsers: 236500,
      usersBeforeRange: 200000,
      newUsers: 36500,
      prevNewUsers: 30000,
      newListings: 100000,
      prevNewListings: 80000,
      activeListings: 40000,
      transactionsCreated: 25000,
      prevTransactionsCreated: 20000,
      transactionsCompleted: 18000,
      prevTransactionsCompleted: 15000,
      reportsCreated: 500,
      prevReportsCreated: 600,
      openReportsNow: 12,
    },
    userRegistrationsDaily: daily,
    listingsCreatedDaily: daily,
    listingsByCategory: [{ categoryId: "c1", nameAr: "كتب مدرسية", count: 60000 }],
    listingsByMode: [
      { mode: "sale", count: 50000 },
      { mode: "exchange", count: 30000 },
      { mode: "free", count: 20000 },
    ],
    transactionsDaily: [{ date: "2025-06-01", createdCount: 100, completedCount: 80 }],
    transactionsByType: [{ type: "exchange", totalCount: 1000, completedCount: 750 }],
    reportsDaily: [{ date: "2025-06-01", count: 5 }],
    reportsByStatus: [{ status: "resolved", count: 400 }],
    reportsByReason: [{ reason: "spam", count: 300 }],
    moderationPerformance: {
      reviewedInRange: 480,
      resolvedInRange: 400,
      dismissedInRange: 80,
      openBacklog: 12,
      avgResolutionHours: 3.5,
      medianResolutionHours: 2.25,
    },
  };

  const view = transformAdvancedAnalytics(raw, normalizeAnalyticsDateRange({}));
  assert.equal(view.userGrowthSeries.length, 365);
  assert.equal(view.userGrowthSeries[364]?.cumulativeUsers, 236500);
  assert.equal(view.summary.newUsers.deltaPercent, 21.7);
  assert.equal(view.listingsByMode[0]?.sharePercent, 50);
  assert.equal(view.transactionsByType[0]?.completionRatePercent, 75);
});

// 5. CSV escaping & formula injection protection
await test("CSV export escapes RFC 4180 characters and neutralizes formula injection", () => {
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  assert.equal(escapeCsvCell("+1+1"), "'+1+1");
  assert.equal(escapeCsvCell("-2+3"), "'-2+3");
  assert.equal(escapeCsvCell("@SUM(A1:A10)"), "'@SUM(A1:A10)");
  assert.equal(escapeCsvCell("  =HYPERLINK()"), "'  =HYPERLINK()");
  // Numeric negatives remain numbers
  assert.equal(escapeCsvCell(-25.5), "-25.5");

  const doc = buildCsvDocument(["Col,1", "Col2"], [["=evil", 'quote"here']]);
  assert.ok(doc.startsWith("\uFEFF"));
  assert.ok(doc.includes('"Col,1",Col2'));
  assert.ok(doc.includes(`'=evil,"quote""here"`));
});

// 6. Exported analytics CSV contains zero PII and includes UTF-8 BOM
await test("buildAnalyticsExportCsv outputs clean UTF-8 BOM CSV for all 3 report types", () => {
  const view = transformAdvancedAnalytics(
    {
      range: {
        from: "2026-06-01T00:00:00Z",
        to: "2026-06-10T23:59:59Z",
        prevFrom: "2026-05-22T00:00:00Z",
        prevTo: "2026-06-01T00:00:00Z",
      },
      summary: {
        totalUsers: 50,
        usersBeforeRange: 40,
        newUsers: 10,
        prevNewUsers: 5,
        newListings: 20,
        prevNewListings: 10,
        activeListings: 15,
        transactionsCreated: 8,
        prevTransactionsCreated: 4,
        transactionsCompleted: 6,
        prevTransactionsCompleted: 3,
        reportsCreated: 2,
        prevReportsCreated: 1,
        openReportsNow: 1,
      },
      userRegistrationsDaily: [{ date: "2026-06-02", count: 10 }],
      listingsCreatedDaily: [{ date: "2026-06-02", count: 20 }],
      listingsByCategory: [{ categoryId: "c1", nameAr: "كتب, خارجية", count: 20 }],
      listingsByMode: [{ mode: "exchange", count: 20 }],
      transactionsDaily: [{ date: "2026-06-02", createdCount: 8, completedCount: 6 }],
      transactionsByType: [{ type: "exchange", totalCount: 8, completedCount: 6 }],
      reportsDaily: [{ date: "2026-06-03", count: 2 }],
      reportsByStatus: [{ status: "resolved", count: 2 }],
      reportsByReason: [{ reason: "spam", count: 2 }],
      moderationPerformance: {
        reviewedInRange: 2,
        resolvedInRange: 2,
        dismissedInRange: 0,
        openBacklog: 1,
        avgResolutionHours: 4,
        medianResolutionHours: 4,
      },
    },
    normalizeAnalyticsDateRange({ from: "2026-06-01", to: "2026-06-10" })
  );

  const summary = buildAnalyticsExportCsv(view, "summary");
  assert.ok(summary.filename.endsWith(".csv"));
  assert.ok(summary.csv.startsWith("\uFEFF"));
  assert.ok(summary.csv.includes("بدون مدفوعات"));

  const daily = buildAnalyticsExportCsv(view, "daily_trends");
  assert.ok(daily.csv.includes("2026-06-02,10,50,20,8,6,0"));

  const dist = buildAnalyticsExportCsv(view, "categories_and_modes");
  assert.ok(dist.csv.includes('"كتب, خارجية"'));
});

// 7. Repository RPC parsing
await test("fetchAdvancedAnalyticsFromDb parses RPC payload and rejects errors cleanly", async () => {
  const okClient = {
    async rpc(fnName) {
      assert.equal(fnName, "admin_get_advanced_analytics");
      return {
        data: {
          range: {
            from: "2026-06-01",
            to: "2026-06-10",
            prev_from: "2026-05-22",
            prev_to: "2026-06-01",
          },
          summary: { total_users: 12, new_users: 3 },
          user_registrations_daily: [{ date: "2026-06-01", count: 3 }],
          listings_created_daily: [],
          listings_by_category: [],
          listings_by_mode: [],
          transactions_daily: [],
          transactions_by_type: [],
          reports_daily: [],
          reports_by_status: [],
          reports_by_reason: [],
          moderation_performance: { reviewed_in_range: 1, avg_resolution_hours: 2.5 },
        },
        error: null,
      };
    },
  };
  const parsed = await fetchAdvancedAnalyticsFromDb(okClient, normalizeAnalyticsDateRange({}));
  assert.equal(parsed.summary.totalUsers, 12);
  assert.equal(parsed.moderationPerformance.avgResolutionHours, 2.5);

  const errClient = {
    async rpc() {
      return { data: null, error: { code: "42501", message: "FORBIDDEN" } };
    },
  };
  await assert.rejects(() =>
    fetchAdvancedAnalyticsFromDb(errClient, normalizeAnalyticsDateRange({}))
  );
});

// 8. Architectural boundaries
await test("analytics UI components have zero Supabase imports and zero inline styles", () => {
  const compDir = path.resolve("src/features/analytics/components");
  for (const file of fs.readdirSync(compDir)) {
    const content = fs.readFileSync(path.join(compDir, file), "utf8");
    assert.equal(content.includes("@supabase"), false, `${file} must not import @supabase`);
    assert.equal(
      content.includes("createSupabase"),
      false,
      `${file} must not create Supabase client`
    );
    assert.equal(content.includes("style={{"), false, `${file} must not use inline styles`);
  }
});

console.log(`\nALL ${passed} ANALYTICS MODULE TESTS PASSED`);
