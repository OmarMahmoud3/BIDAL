import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import nextConfig from "../next.config.ts";
import { isValidUuid } from "../src/lib/utils/index.ts";

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

// 1. QA-M01 + QA-L04: HTTP Security Headers & Turbopack root
await test("next.config.ts enforces security headers, disables X-Powered-By, and pins turbopack.root", async () => {
  const config = nextConfig.default ?? nextConfig;
  assert.equal(config.poweredByHeader, false);
  assert.ok(config.turbopack?.root, "turbopack.root should be configured");
  assert.equal(typeof config.headers, "function");

  const rules = await config.headers();
  const catchAll = rules.find((r) => r.source === "/:path*");
  assert.ok(catchAll, "Missing /:path* security header rule");

  const headerMap = new Map(catchAll.headers.map((h) => [h.key, h.value]));
  assert.equal(headerMap.get("X-Frame-Options"), "DENY");
  assert.equal(headerMap.get("X-Content-Type-Options"), "nosniff");
  assert.equal(headerMap.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.ok(headerMap.get("Permissions-Policy")?.includes("camera=()"));
  assert.ok(headerMap.get("Strict-Transport-Security")?.includes("max-age=31536000"));
  assert.ok(headerMap.get("Content-Security-Policy")?.includes("frame-ancestors 'none'"));
  assert.ok(headerMap.get("Content-Security-Policy")?.includes("object-src 'none'"));
});

// 2. QA-M01: Health endpoint sets Cache-Control: no-store
await test("/api/health enforces Cache-Control: no-store", () => {
  const healthSrc = fs.readFileSync(path.resolve("src/app/api/health/route.ts"), "utf8");
  assert.ok(healthSrc.includes("no-store"));
});

// 3. QA-M02: Safe error.tsx and loading.tsx boundaries
await test("dashboard error.tsx and loading.tsx exist and never leak raw error stacks", () => {
  const errSrc = fs.readFileSync(path.resolve("src/app/(dashboard)/error.tsx"), "utf8");
  assert.ok(errSrc.startsWith('"use client";'));
  assert.equal(errSrc.includes("error.stack"), false, "Must never display error.stack");
  assert.equal(errSrc.includes("error.message"), false, "Must never display raw error.message");

  const loadSrc = fs.readFileSync(path.resolve("src/app/(dashboard)/loading.tsx"), "utf8");
  assert.ok(loadSrc.includes("StatCardSkeleton"));
  assert.ok(loadSrc.includes("TableSkeleton"));
});

// 4. QA-L03: Centralized RFC 4122 UUID validation
await test("centralized isValidUuid enforces strict RFC 4122 UUIDs", () => {
  assert.equal(isValidUuid("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(isValidUuid("00000000-0000-0000-0000-000000000000"), false); // v0 invalid
  assert.equal(isValidUuid("not-a-uuid"), false);
  assert.equal(isValidUuid(null), false);
  assert.equal(isValidUuid(undefined), false);
});

console.log(`\nALL ${passed} SECURITY HARDENING TESTS PASSED`);
