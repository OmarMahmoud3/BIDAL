/**
 * BIDAL Admin Dashboard — Task 4 Authentication & Route Protection Verification
 * Tests actual TypeScript modules for open-redirect safety, validation,
 * session fixation protection, expired-session detection, logout, and proxy routing.
 *
 * Run from admin-dashboard/: node scripts/test-admin-auth.mjs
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
  });

  return mod.exports;
}

function createMockNextServer() {
  class MockCookies {
    constructor(initial = []) {
      this.map = new Map();
      for (const c of initial) this.map.set(c.name, { ...c });
    }
    getAll() {
      return Array.from(this.map.values());
    }
    set(nameOrObj, value, options) {
      if (typeof nameOrObj === "object") {
        this.map.set(nameOrObj.name, { ...nameOrObj });
      } else {
        this.map.set(nameOrObj, { name: nameOrObj, value, options });
      }
    }
  }

  class MockNextResponse {
    constructor(status, headers = {}) {
      this.status = status;
      this.headers = new Map(Object.entries(headers));
      this.cookies = new MockCookies();
    }
    static next() {
      return new MockNextResponse(200);
    }
    static redirect(url) {
      return new MockNextResponse(307, { location: String(url) });
    }
    static json(body, init = {}) {
      const res = new MockNextResponse(init.status ?? 200);
      res.body = body;
      return res;
    }
  }

  return { NextResponse: MockNextResponse, MockCookies };
}

async function main() {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://crlskecxfavjcywlqspl.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key_only";

    // 1. Open redirect & redirect loop protection
    const redirectMod = loadTsModule("src/features/auth/utils/redirect.ts");
    const unsafeTargets = [
      "https://evil.com/phish",
      "http://evil.com",
      "//evil.com/path",
      "/\\evil.com",
      "/login",
      "/login?next=/",
      "/login/callback",
      "/api/health",
      "/users\r\nSet-Cookie: bad=1",
      "javascript:alert(1)",
      "",
      null,
      undefined,
    ];
    for (const target of unsafeTargets) {
      assert.equal(
        redirectMod.sanitizeRedirectPath(target, "/"),
        "/",
        `Expected unsafe redirect "${String(target)}" to fall back to "/"`
      );
    }
    assert.equal(redirectMod.sanitizeRedirectPath("/users?page=2", "/"), "/users?page=2");
    assert.equal(redirectMod.sanitizeRedirectPath("/listings", "/"), "/listings");
    assert.equal(redirectMod.getAuthNotice("injected_arbitrary_text"), null);
    assert.equal(redirectMod.getAuthNotice("session_expired")?.variant, "warning");
    console.log("PASS: 1. Open redirect, redirect loop, and notice injection strictly blocked");

    // 2. Login Zod validation schema
    const schemaMod = loadTsModule("src/features/auth/schemas/login.schema.ts");
    assert.equal(schemaMod.loginSchema.safeParse({ email: "", password: "" }).success, false);
    assert.equal(
      schemaMod.loginSchema.safeParse({ email: "not-an-email", password: "password123" }).success,
      false
    );
    assert.equal(
      schemaMod.loginSchema.safeParse({ email: "admin@bidal.app", password: "123" }).success,
      false
    );
    const validParsed = schemaMod.loginSchema.safeParse({
      email: "  Admin@Bidal.App ",
      password: "StrongPassword123!",
      next: "/users",
    });
    assert.equal(validParsed.success, true);
    assert.equal(validParsed.data.email, "admin@bidal.app");
    console.log("PASS: 2. Login Zod schema validates and normalizes inputs cleanly");

    // 3. Server-side authenticateWithPassword (invalid & valid + session fixation protection)
    let signOutCalls = 0;
    let signInCalls = 0;
    let currentCookies = [{ name: "sb-crlskecxfavjcywlqspl-auth-token", value: "stale-cookie" }];

    const authServiceMod = loadTsModule("src/features/auth/services/auth.service.ts", {
      "next/headers": {
        async cookies() {
          return { getAll: () => currentCookies };
        },
      },
      "next/navigation": {
        redirect(target) {
          const err = new Error(`NEXT_REDIRECT:${target}`);
          err.redirectTarget = target;
          throw err;
        },
      },
      "@/lib/supabase/server": {
        async createSupabaseServerClient() {
          return {
            auth: {
              async signOut(opts) {
                assert.equal(opts?.scope, "local");
                signOutCalls += 1;
                return { error: null };
              },
              async signInWithPassword({ email, password }) {
                signInCalls += 1;
                if (
                  (email === "admin@bidal.app" || email === "student@bidal.app") &&
                  password === "ValidPass123!"
                ) {
                  return {
                    data: {
                      user: { id: "u-1", email, last_sign_in_at: "2026-12-26T14:00:00Z" },
                    },
                    error: null,
                  };
                }
                return {
                  data: { user: null },
                  error: { message: "Invalid login credentials", status: 400 },
                };
              },
            },
            async rpc(name) {
              assert.equal(name, "get_my_admin_context");
              if (signInCalls === 4) {
                return { data: [], error: null };
              }
              return {
                data: [
                  {
                    user_id: "u-1",
                    role: "super_admin",
                    is_active: true,
                    permissions: ["overview.read"],
                  },
                ],
                error: null,
              };
            },
          };
        },
      },
      "@/lib/supabase/session": {
        async getVerifiedServerUser() {
          return { ok: true, data: { configured: true, user: null } };
        },
        async signOutServerSessionLocal() {
          signOutCalls += 1;
          return { ok: true, data: null };
        },
      },
    });

    const invalidRes = await authServiceMod.authenticateWithPassword({
      email: "admin@bidal.app",
      password: "WrongPassword!",
    });
    assert.equal(invalidRes.ok, false);
    assert.match(invalidRes.message, /بيانات الدخول غير صحيحة/);
    assert.equal(signOutCalls, 1, "Stale auth cookie should be cleared before signInWithPassword");

    const validRes = await authServiceMod.authenticateWithPassword({
      email: "admin@bidal.app",
      password: "ValidPass123!",
      next: "https://evil.com",
    });
    assert.equal(validRes.ok, true);
    assert.equal(validRes.redirectTo, "/", "Unsafe next param must be sanitized to /");
    assert.equal(signInCalls, 2);

    const validNextRes = await authServiceMod.authenticateWithPassword({
      email: "admin@bidal.app",
      password: "ValidPass123!",
      next: "/listings?status=active",
    });
    assert.equal(validNextRes.ok, true);
    assert.equal(validNextRes.redirectTo, "/listings?status=active");

    const nonAdminRes = await authServiceMod.authenticateWithPassword({
      email: "student@bidal.app",
      password: "ValidPass123!",
    });
    assert.equal(nonAdminRes.ok, false);
    assert.match(nonAdminRes.message, /غير مصرح/);
    console.log(
      "PASS: 3. Server login handles valid/invalid/non-admin credentials, clears stale sessions, and sanitizes redirects"
    );

    // 4. requireAuthenticatedSession differentiates expired session vs fresh unauthenticated visit
    currentCookies = [{ name: "sb-crlskecxfavjcywlqspl-auth-token", value: "expired" }];
    await assert.rejects(
      () => authServiceMod.requireAuthenticatedSession("/reports"),
      (err) => err.redirectTarget === "/login?reason=session_expired&next=%2Freports"
    );

    currentCookies = [];
    await assert.rejects(
      () => authServiceMod.requireAuthenticatedSession("/reports"),
      (err) => err.redirectTarget === "/login?reason=auth_required&next=%2Freports"
    );

    await authServiceMod.terminateCurrentSession();
    console.log(
      "PASS: 4. Server layout gate distinguishes expired sessions from unauthenticated visits and supports local logout"
    );

    // 5. Proxy route protection, expired cookie cleanup, and loop prevention
    const { NextResponse, MockCookies } = createMockNextServer();
    let mockProxyUser = null;
    const proxyMod = loadTsModule("src/lib/supabase/proxy.ts", {
      "next/server": { NextResponse },
      "@supabase/ssr": {
        createServerClient() {
          return {
            auth: {
              async getUser() {
                return { data: { user: mockProxyUser }, error: null };
              },
            },
          };
        },
      },
    });

    const makeReq = (pathname, search = "", cookiesList = [], method = "GET") => {
      const fullUrl = `http://localhost:3000${pathname}${search}`;
      const u = new URL(fullUrl);
      return {
        url: fullUrl,
        method,
        nextUrl: {
          pathname: u.pathname,
          search: u.search,
          searchParams: u.searchParams,
        },
        cookies: new MockCookies(cookiesList),
      };
    };

    // 5a. Unauthenticated GET / -> redirect to /login?reason=auth_required
    mockProxyUser = null;
    const r1 = await proxyMod.updateSupabaseSession(makeReq("/"));
    assert.equal(r1.status, 307);
    assert.equal(r1.headers.get("location"), "http://localhost:3000/login?reason=auth_required");

    // 5b. Unauthenticated GET /login -> 200 (no redirect loop)
    const r2 = await proxyMod.updateSupabaseSession(makeReq("/login"));
    assert.equal(r2.status, 200);

    // 5c. Expired cookie on GET /users -> redirect with reason=session_expired + cookie cleared
    const r3 = await proxyMod.updateSupabaseSession(
      makeReq("/users", "?page=2", [{ name: "sb-crlskecxfavjcywlqspl-auth-token", value: "old" }])
    );
    assert.equal(r3.status, 307);
    assert.equal(
      r3.headers.get("location"),
      "http://localhost:3000/login?reason=session_expired&next=%2Fusers%3Fpage%3D2"
    );
    const clearedCookie = r3.cookies
      .getAll()
      .find((c) => c.name === "sb-crlskecxfavjcywlqspl-auth-token");
    assert.equal(clearedCookie?.options?.maxAge, 0, "Stale auth cookie must be expired");

    // 5d. Authenticated GET /login?next=https://evil.com -> redirect to /
    mockProxyUser = { id: "u-1", email: "admin@bidal.app" };
    const r4 = await proxyMod.updateSupabaseSession(makeReq("/login", "?next=https://evil.com"));
    assert.equal(r4.status, 307);
    assert.equal(r4.headers.get("location"), "http://localhost:3000/");

    // 5e. Public /api/health passes through unauthenticated
    mockProxyUser = null;
    const r5 = await proxyMod.updateSupabaseSession(makeReq("/api/health"));
    assert.equal(r5.status, 200);

    console.log(
      "PASS: 5. Proxy enforces auth, clears expired cookies, prevents redirect loops & open redirects"
    );

    console.log("\nALL_ADMIN_AUTH_TESTS_PASSED");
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
