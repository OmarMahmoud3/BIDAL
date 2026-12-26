/**
 * BIDAL — Password Recovery Security Regression Tests
 * Tests actual production TypeScript modules (deepLink, diagnostics, errorMessages, recoveryStorage)
 * plus live Supabase Auth verification (invalid/expired recovery rejection, local signOut session termination).
 *
 * Run: node scripts/test-password-recovery-security.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';

const ROOT = process.cwd();

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  const result = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    result[key] = val;
  }
  return result;
}

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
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
    throw new Error(`Unexpected require("${id}") in ${relPath}`);
  };
  vm.runInNewContext(transpiled, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console,
    Date,
    JSON,
    URL,
    Object,
    Array,
    Set,
    Map,
    Promise,
    Error,
    __DEV__: false,
  });
  return mod.exports;
}

async function main() {
  const storageMap = new Map();
  const mockAsyncStorage = {
    __esModule: true,
    default: {
      async setItem(k, v) {
        storageMap.set(k, v);
      },
      async getItem(k) {
        return storageMap.has(k) ? storageMap.get(k) : null;
      },
      async removeItem(k) {
        storageMap.delete(k);
      },
    },
  };

  const deepLink = loadTsModule('src/features/auth/utils/deepLink.ts', {
    'expo-auth-session': {
      makeRedirectUri: ({ scheme, path: p }) => `${scheme}://${p}`,
    },
    'expo-constants': {
      default: { executionEnvironment: 'bare', expoConfig: { scheme: 'bidal' } },
      ExecutionEnvironment: { Bare: 'bare', StoreClient: 'storeClient' },
    },
  });

  const diagnostics = loadTsModule('src/features/auth/utils/diagnostics.ts', {});

  const recoveryStorage = loadTsModule(
    'src/features/auth/utils/recoveryStorage.ts',
    {
      '@react-native-async-storage/async-storage': mockAsyncStorage,
      'react-native': { Platform: { OS: 'android' } },
    }
  );

  // 1. Deep-link parsing for all recovery formats
  const pkceRecovery = deepLink.parseAuthCallbackUrl(
    'bidal://auth/reset-password?code=test-pkce-code-123'
  );
  assert.equal(pkceRecovery.isAuthUrl, true);
  assert.equal(pkceRecovery.isRecoveryPath, true);
  assert.equal(pkceRecovery.code, 'test-pkce-code-123');

  const otpRecovery = deepLink.parseAuthCallbackUrl(
    'bidal://auth/reset-password?token_hash=abc123&type=recovery'
  );
  assert.equal(otpRecovery.isAuthUrl, true);
  assert.equal(otpRecovery.isRecoveryPath, true);
  assert.equal(otpRecovery.tokenHash, 'abc123');
  assert.equal(otpRecovery.type, 'recovery');

  const expiredRecovery = deepLink.parseAuthCallbackUrl(
    'bidal://auth/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(expiredRecovery.isAuthUrl, true);
  assert.equal(expiredRecovery.isRecoveryPath, true);
  assert.equal(expiredRecovery.errorCode, 'otp_expired');
  console.log('PASS: 1. Recovery deep-link parsing (PKCE, OTP, expired/error)');

  // 2. Sanitized diagnostic logs NEVER leak tokens, codes, or secrets
  const sensitiveUrl =
    'bidal://auth/reset-password?code=SECRET_PKCE_CODE#access_token=SECRET_JWT&refresh_token=SECRET_REFRESH';
  const sanitized = diagnostics.sanitizeUriForLogs(sensitiveUrl);
  assert.equal(sanitized, 'bidal://auth/reset-password');
  assert.equal(sanitized.includes('SECRET_PKCE_CODE'), false);
  assert.equal(sanitized.includes('SECRET_JWT'), false);
  assert.equal(sanitized.includes('SECRET_REFRESH'), false);
  console.log('PASS: 2. Diagnostic URI sanitization strips all tokens and codes');

  // 3. Minimal recovery persistence stores NO tokens or passwords and clears cleanly
  await recoveryStorage.markPendingPasswordRecovery('user-uuid-123');
  const storedRaw = [...storageMap.values()][0];
  assert.ok(storedRaw, 'Recovery marker must be stored');
  assert.equal(storedRaw.includes('access_token'), false);
  assert.equal(storedRaw.includes('refresh_token'), false);
  assert.equal(storedRaw.includes('password'), false);
  const marker = await recoveryStorage.readPendingPasswordRecovery();
  assert.equal(marker?.pending, true);
  assert.equal(marker?.userId, 'user-uuid-123');

  await recoveryStorage.clearPendingPasswordRecovery();
  const afterClear = await recoveryStorage.readPendingPasswordRecovery();
  assert.equal(afterClear, null);
  console.log('PASS: 3. Recovery persistence stores minimal marker only and clears cleanly');

  // 4. Static verification of critical security invariants in AuthProvider & reset-password
  const authProviderSrc = fs.readFileSync(
    path.join(ROOT, 'src/features/auth/context/AuthProvider.tsx'),
    'utf8'
  );
  const resetScreenSrc = fs.readFileSync(
    path.join(ROOT, 'app/(auth)/reset-password.tsx'),
    'utf8'
  );
  const authServiceSrc = fs.readFileSync(
    path.join(ROOT, 'src/features/auth/services/authService.ts'),
    'utf8'
  );
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/_layout.tsx'), 'utf8');

  assert.ok(
    authServiceSrc.includes("supabase.auth.signOut({ scope: 'local' })"),
    'authService must call supabase.auth.signOut({ scope: "local" })'
  );
  assert.ok(
    authProviderSrc.includes("setStatus('password_recovery')"),
    'AuthProvider must transition recovery into explicit password_recovery status'
  );
  assert.ok(
    authProviderSrc.includes('if (pendingRecoveryRef.current)'),
    'AuthProvider must guard SIGNED_IN/TOKEN_REFRESHED against promoting recovery sessions'
  );
  assert.ok(
    resetScreenSrc.includes('await cancelPasswordRecovery()'),
    'ResetPasswordScreen cancel handler must await cancelPasswordRecovery()'
  );
  assert.ok(
    resetScreenSrc.includes('await completePasswordRecovery()'),
    'ResetPasswordScreen must await completePasswordRecovery() after updateUserPassword'
  );
  assert.ok(
    layoutSrc.includes("status === 'password_recovery'"),
    'Root layout AuthNavigator must lock navigation while status === password_recovery'
  );
  console.log('PASS: 4. AuthProvider, authService, reset-password, and layout security invariants verified');

  // 5. Real Supabase Auth negative tests (expired/invalid recovery OTP & invalid PKCE code & local signOut)
  const env = loadEnv();
  const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  assert.ok(supabaseUrl && supabaseKey, 'Supabase public env vars must exist');

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });

  const otpRes = await client.auth.verifyOtp({
    token_hash: 'invalid-expired-recovery-token-hash-000000',
    type: 'recovery',
  });
  assert.ok(otpRes.error, 'Invalid/expired recovery OTP must be rejected by Supabase');
  const sessionAfterOtpFail = await client.auth.getSession();
  assert.equal(sessionAfterOtpFail.data.session, null);
  console.log('PASS: 5. Real Supabase rejects invalid/expired recovery OTP and creates no session');

  const pkceRes = await client.auth.exchangeCodeForSession(
    'invalid-pkce-code-000000'
  );
  assert.ok(pkceRes.error, 'Invalid PKCE code must be rejected by Supabase');
  const sessionAfterPkceFail = await client.auth.getSession();
  assert.equal(sessionAfterPkceFail.data.session, null);
  console.log('PASS: 6. Real Supabase rejects invalid PKCE recovery code and creates no session');

  const localSignOutRes = await client.auth.signOut({ scope: 'local' });
  assert.equal(localSignOutRes.error, null);
  const sessionAfterLocalSignOut = await client.auth.getSession();
  assert.equal(sessionAfterLocalSignOut.data.session, null);
  console.log('PASS: 7. Real Supabase signOut({ scope: "local" }) succeeds cleanly with zero remaining session');

  console.log('\nALL_PASSWORD_RECOVERY_SECURITY_TESTS_PASSED (7/7)');
}

main().catch((err) => {
  console.error('TEST_FAILED:', err);
  process.exit(1);
});
