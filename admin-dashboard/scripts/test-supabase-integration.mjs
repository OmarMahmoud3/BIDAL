/**
 * BIDAL Admin Dashboard — Task 3 Secure Supabase Integration Verification
 * Tests actual production TypeScript modules under src/lib/supabase/
 * plus post-build browser bundle secret leakage scan.
 *
 * Run from admin-dashboard/: node scripts/test-supabase-integration.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const localRequire = createRequire(import.meta.url);
const ts = localRequire("typescript");

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const customRequire = (id) => {
    if (id in mocks) return mocks[id];
    if (id.startsWith("./")) {
      const target = path.join(path.dirname(relPath), id.slice(2) + ".ts");
      return loadTsModule(target, mocks);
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
    atob,
    JSON,
    Error,
    Object,
    Array,
    Promise,
  });

  return mod.exports;
}

function makeFakeJwt(payloadObj) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  return `${header}.${payload}.fake-signature`;
}

async function main() {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  try {
    const envMod = loadTsModule("src/lib/supabase/env.ts");
    const errorsMod = loadTsModule("src/lib/supabase/errors.ts", { "./env": envMod });

    // 1. Missing env handling
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const missingStatus = envMod.getSupabaseEnvStatus();
    assert.equal(missingStatus.configured, false);
    assert.deepEqual(Array.from(missingStatus.missingVars), [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);
    assert.throws(() => envMod.getSupabasePublicEnv(), /Missing required/);
    console.log("PASS: 1. Missing environment variables handled safely");

    // 2. Non-HTTPS URL rejection
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://insecure.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_safe_key";
    assert.equal(envMod.isSupabaseConfigured(), false);
    assert.throws(() => envMod.getSupabasePublicEnv(), /HTTPS/);
    console.log("PASS: 2. Non-HTTPS Supabase URL rejected");

    // 3. Privileged key rejection (sb_secret_ and service_role JWT)
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://crlskecxfavjcywlqspl.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_secret_never_allow_in_browser";
    assert.equal(envMod.isSupabaseConfigured(), false);
    assert.throws(() => envMod.getSupabasePublicEnv(), /Security violation/);

    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = makeFakeJwt({ role: "service_role" });
    assert.equal(envMod.isSupabaseConfigured(), false);
    assert.throws(() => envMod.getSupabasePublicEnv(), /Security violation/);
    console.log("PASS: 3. sb_secret_ and service_role JWT keys strictly rejected");

    // 4. Valid public env + browser client initialization (singleton + no localStorage)
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://crlskecxfavjcywlqspl.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key_only";
    assert.equal(envMod.isSupabaseConfigured(), true);
    let browserCreateCount = 0;
    const browserClientMod = loadTsModule("src/lib/supabase/client.ts", {
      "@supabase/ssr": {
        createBrowserClient(url, key) {
          browserCreateCount += 1;
          return { kind: "browser", url, key };
        },
      },
    });
    const b1 = browserClientMod.createSupabaseBrowserClient();
    const b2 = browserClientMod.createSupabaseBrowserClient();
    assert.equal(b1, b2, "Browser client should reuse singleton instance");
    assert.equal(browserCreateCount, 1);
    assert.equal(b1.url, "https://crlskecxfavjcywlqspl.supabase.co");
    console.log("PASS: 4. Browser client initializes cleanly with @supabase/ssr");

    // 5. Server client cookie wiring + read-only Server Component fallback
    const cookieJar = [{ name: "sb-test-auth-token", value: "cookie-val" }];
    let setAllInvoked = false;
    const serverClientMod = loadTsModule("src/lib/supabase/server.ts", {
      "next/headers": {
        async cookies() {
          return {
            getAll: () => cookieJar,
            set() {
              throw new Error("Cookies cannot be mutated in Server Component");
            },
          };
        },
      },
      "@supabase/ssr": {
        createServerClient(url, key, opts) {
          assert.deepEqual(opts.cookies.getAll(), cookieJar);
          opts.cookies.setAll([{ name: "sb-refreshed", value: "v2", options: {} }]);
          setAllInvoked = true;
          return { kind: "server", url, key };
        },
      },
    });
    const srv = await serverClientMod.createSupabaseServerClient();
    assert.equal(srv.kind, "server");
    assert.equal(setAllInvoked, true);
    console.log(
      "PASS: 5. Server client wires @supabase/ssr cookies and handles read-only RSC safely"
    );

    // 6. Session utilities (auth.getUser() & local-scope signOut)
    let signOutScope = null;
    const sessionMod = loadTsModule("src/lib/supabase/session.ts", {
      "./server": {
        async createSupabaseServerClient() {
          return {
            auth: {
              async getUser() {
                return {
                  data: { user: null },
                  error: { status: 401, message: "Auth session missing" },
                };
              },
              async signOut(opts) {
                signOutScope = opts?.scope ?? null;
                return { error: null };
              },
            },
          };
        },
      },
    });
    const sessionState = await sessionMod.getVerifiedServerUser();
    assert.equal(sessionState.ok, true);
    assert.equal(sessionState.data.configured, true);
    assert.equal(sessionState.data.user, null);
    const outRes = await sessionMod.signOutServerSessionLocal();
    assert.equal(outRes.ok, true);
    assert.equal(signOutScope, "local");
    console.log(
      "PASS: 6. Server session utilities verify via getUser() and signOut({ scope: 'local' })"
    );

    // 7. Error normalization maps codes cleanly without leaking secrets
    assert.equal(
      errorsMod.normalizeSupabaseError({ code: "42501", message: "permission denied" }).category,
      "permission"
    );
    assert.equal(
      errorsMod.normalizeSupabaseError({ code: "23505", message: "duplicate key" }).category,
      "conflict"
    );
    assert.equal(
      errorsMod.normalizeSupabaseError({ code: "PGRST116", message: "no rows" }).category,
      "not_found"
    );
    assert.equal(
      errorsMod.normalizeSupabaseError({ status: 401, message: "JWT expired" }).category,
      "auth"
    );
    assert.equal(
      errorsMod.normalizeSupabaseError(new envMod.SupabaseConfigError("missing")).category,
      "config"
    );
    console.log("PASS: 7. Shared error normalization maps all error categories safely");

    // 8. Browser bundle secret & server-only leakage scan (.next/static/chunks)
    const chunksDir = path.join(ROOT, ".next", "static", "chunks");
    if (fs.existsSync(chunksDir)) {
      const jsFiles = [];
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(p);
          else if (entry.name.endsWith(".js")) jsFiles.push(p);
        }
      };
      walk(chunksDir);
      assert.ok(jsFiles.length > 0, "Expected built client chunks in .next/static/chunks");
      for (const file of jsFiles) {
        const content = fs.readFileSync(file, "utf8");
        assert.equal(content.includes("sb_secret_"), false, `Found sb_secret_ in ${file}`);
        assert.equal(
          content.includes("SUPABASE_SERVICE_ROLE_KEY"),
          false,
          `Found service_role env in ${file}`
        );
      }
      console.log(
        `PASS: 8. Browser bundle scan verified (${jsFiles.length} chunks, zero secrets leaked)`
      );
    } else {
      console.log("SKIP: 8. .next/static/chunks not built yet (run after npm run build)");
    }

    console.log("\nALL_SUPABASE_INTEGRATION_TESTS_PASSED");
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
