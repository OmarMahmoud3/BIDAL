# BIDAL Push Notifications — Phase 2.4 Pre-Implementation Security & Reliability Review

**Date:** 2026-12-27  
**Mode:** STRICT READ-ONLY / DESIGN VALIDATION ONLY (Zero SQL executed, zero migrations written, zero DB/Edge Function/mobile/Git changes, zero packages installed)  
**Reviewed Architecture:** `docs/PUSH_NOTIFICATIONS_PHASE_2_3_ARCHITECTURE_VALIDATION.md`  
**Verified References:** Live Supabase read-only metadata (`crlskecxfavjcywlqspl`, PostgreSQL `17.12`), Expo SDK `v58.0.0` official docs (`C:\Users\om776\.expo\agent-cli\docs\versions\v58.0.0`), `mobile-app/package.json`, `mobile-app/app.json`, `mobile-app/src/features/notifications/`, `supabase/functions/send-push-notification/index.ts`.

---

## 1. Executive Decision

### **APPROVED WITH CONDITIONS**

Option 2 (**Installation-Key Proof of Possession via `expo-secure-store` + Ed25519 + Normalized `push_delivery_tickets` + Fencing-Token Dispatch Lease**) is architecturally sound, solves the Silent-Push unreliability on Android OEMs, and eliminates remote token takeover — **provided all 6 mandatory conditions in Section 10 are satisfied during implementation**.

---

## 2. Verified Facts vs. Assumptions

| Statement | Classification | Evidence Source |
| --- | --- | --- |
| `expo-secure-store` recommended version for Expo SDK 58 is `~58.0.4` (not yet installed in `mobile-app/package.json`). | **VERIFIED FACT** | `docs/versions/v58.0.0/sdk/securestore.md:17`, `mobile-app/package.json`. |
| `SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` exists in Expo SDK 58 (`keychainAccessible` option). | **VERIFIED FACT** | `docs/versions/v58.0.0/sdk/securestore.md:241`. |
| On Android, `expo-secure-store` encrypts values with Android Keystore in `SharedPreferences`, auto-excludes itself from Android Auto Backup (`configureAndroidBackup: true`), and deletes data on uninstall. | **VERIFIED FACT** | `docs/versions/v58.0.0/sdk/securestore.md:67,82,94,122`. |
| On iOS, `expo-secure-store` stores items in Keychain (`kSecClassGenericPassword`) and **persists across app uninstallations** for the same `bundleIdentifier`. | **VERIFIED FACT** | `docs/versions/v58.0.0/sdk/securestore.md:88,95`. |
| `expo-crypto` (`~58.0.9`) is already installed in `mobile-app/package.json` and provides `Crypto.getRandomValues(typedArray)` and `Crypto.digest(SHA512, ...)`. | **VERIFIED FACT** | `mobile-app/package.json:14`, `docs/versions/v58.0.0/sdk/crypto.md:557`. |
| `AndroidNotificationVisibility.PRIVATE` (`= 2`) exists in `expo-notifications` SDK 58 (`~58.1.12`). | **VERIFIED FACT** | `docs/versions/v58.0.0/sdk/notifications.md:2566`. |
| `public.push_tokens` has `0` rows, `UNIQUE (user_id, expo_push_token)` constraint (`contype = 'u'`), 4 owner RLS policies, 0 triggers. | **VERIFIED FACT** | Prior live read-only inspection (`crlskecxfavjcywlqspl`). |
| `public.notifications` has `22` rows (`100% pending`), 12 columns, `trg_notifications_enforce_update` (`SECURITY INVOKER`, 10 immutable columns + `read_at` auto-fill). | **VERIFIED FACT** | Prior live read-only inspection (`pg_get_functiondef`). |
| `pgcrypto` is in schema `extensions`; `service_role` has `USAGE = true` on `public` and `USAGE = false` on `private`; `authenticator` has `8s` timeouts. | **VERIFIED FACT** | Prior live read-only inspection. |
| Deno in Supabase Edge Runtime supports `crypto.subtle.importKey('raw', ..., 'Ed25519')` + `crypto.subtle.verify('Ed25519', ...)`. | **ASSUMPTION (Must verify in Phase 3 Edge Runtime test)** | Supported in modern Deno 1.37+/2.x; must be explicitly tested on live Supabase Edge Runtime before production use. |
| Remote Expo Dashboard FCM V1 Service Account Key is active for `@omar044/bidal`. | **ASSUMPTION (User-confirmed; unverified via CLI)** | `eas credentials` is interactive-only; runtime-verified only on fresh Android EAS build. |

---

## 3. Findings Classified by Severity

### Critical (0)
*None — no unmitigated architectural blocker prevents proceeding once conditions are met.*

### High (3)

#### [P24-H01] Privacy Regression in Phase 2.3: Proposed `lockscreenVisibility: PUBLIC`
- **Detail:** Phase 2.3 suggested setting `lockscreenVisibility: PUBLIC` on Android channels, contradicting strict privacy requirements.
- **Required Fix:** Set `lockscreenVisibility: AndroidNotificationVisibility.PRIVATE` (`2`) on **all** Android notification channels (`bidal-messages`, `bidal-default`) AND continue emitting generic non-sensitive notification bodies.

#### [P24-H02] `@noble/ed25519` Runtime Crash Risk on React Native / Hermes Without Explicit SHA-512 & RNG Wiring
- **Detail:** `@noble/ed25519` defaults to Web Crypto `globalThis.crypto.subtle.digest('SHA-512', ...)`, which is **absent in React Native Hermes**. Calling `signAsync()` without configuring `etc.sha512Async` will throw a runtime error.
- **Required Fix:** Wire `@noble/ed25519`'s `etc.sha512Async` to `expo-crypto`'s `Crypto.digest(CryptoDigestAlgorithm.SHA512, ...)` (already installed at `~58.0.9`) and generate private seeds via `Crypto.getRandomBytesAsync(32)`. Verify with an on-device Hermes smoke test.

#### [P24-H03] Overstated Hardware-Backed Signing Claim
- **Detail:** `expo-secure-store` encrypts key material *at rest* with Android Keystore / iOS Keychain, **but** calling `getItemAsync()` decrypts and loads the 32-byte Ed25519 seed into JavaScript/Hermes heap memory to sign with `@noble/ed25519`.
- **Required Fix:** Explicitly classify this protection as **Keystore-encrypted-at-rest storage with JS-memory signing**, NOT hardware-backed non-extractable TEE/StrongBox signing. (Non-extractable hardware signing would require a custom native Kotlin/Swift Expo Module using Android `KeyPairGenerator` / iOS Secure Enclave `SecKeyCreateRandomKey`.)

### Medium (3)

#### [P24-M01] `SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` Deprecation Notice & Platform Semantics
- **Detail:** Official Expo SDK v58.0.0 docs (`securestore.md:241-251`) note that `keychainAccessible` is an iOS Keychain attribute (ignored on Android) and mark `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` with a doc deprecation warning (actually a known upstream doc ordering quirk for `ALWAYS`, while `WHEN_UNLOCKED_THIS_DEVICE_ONLY` is non-deprecated and stricter!).
- **Required Fix:** Use `SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY` (key only readable while the device is unlocked and never migrated to a new device via iCloud/iTunes backup — ideal because push registration & account-switch PoP happen in the unlocked foreground!).

#### [P24-M02] Backward-Compatibility Impact of `uq_push_tokens_active_token` on Old Installed APKs
- **Detail:** Existing APKs execute direct `.from('push_tokens').upsert(...)`. Adding `uq_push_tokens_active_token` (`WHERE is_active = true`) causes an old APK on a shared device (where Account A did not sign out online) to receive `23505` instead of silently creating a duplicate active owner.
- **Impact:** Security-positive (prevents cross-account leak) and non-crashing (`notificationsService.ts:152` catches errors safely), **but** old APKs cannot complete shared-device token transfers until upgraded to the Phase 4 build. Must be documented in rollout notes.

#### [P24-M03] Missing Scheduled Sweeper & Receipt Poller Wiring
- **Detail:** An `AFTER INSERT` Database Webhook only fires once. Without a scheduled sweeper (every 2–5 minutes) and receipt poller (every 15 minutes), crashed `'processing'` notifications and async `DeviceNotRegistered` receipts are never processed.
- **Required Fix:** Include scheduled execution plan (Supabase `pg_cron` + `pg_net` or external cron calling `sweep-push-notifications` & `poll-push-receipts` authenticated via `PUSH_WEBHOOK_SECRET`) in Phase 3.

### Low (2)

#### [P24-L01] iOS Keychain Persistence Across Reinstalls
- **Detail:** On iOS, `expo-secure-store` survives app uninstall/reinstall for `com.bidal.app`, whereas APNs/Expo Push Token rotates. This is harmless (the retained installation key simply signs for the new token `T_new`), but key rotation & revocation endpoints must exist if a user wipes/resets their device identity.

#### [P24-L02] First-Binding (TOFU) Limitation
- **Detail:** Installation-Key PoP cryptographically prevents all **subsequent** takeovers of an active token `T`, but relies on Trust On First Use (TOFU) for the very first registration of a brand-new token `T`. Acceptable for BIDAL MVP; can be upgraded later with Play Integrity / Firebase App Check if threat level warrants it.

---

## 4. Detailed Security Analysis (Review A — Installation Key)

1. **Expo SDK 58 Compatibility:** `expo-secure-store@~58.0.4` is officially supported on Android & iOS in SDK 58; requires adding `"expo-secure-store"` plugin (`configureAndroidBackup: true`) to `mobile-app/app.json` and rebuilding the native APK.
2. **Storage Protection Boundary:**
   - **At Rest (Android):** Encrypted with Android Keystore key inside app-private `SharedPreferences`; excluded from Android Auto Backup; wiped on uninstall or Clear App Data.
   - **At Rest (iOS):** Stored in Keychain as `kSecClassGenericPassword` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; never migrated to another device; persists across reinstalls on the same device.
   - **In Use (Runtime):** Exported into Hermes JS memory for the duration of `ed25519.signAsync(...)`. Zeroize/avoid keeping long-lived global copies in JS memory; read from SecureStore only during signing/registration, never log or serialize to `AsyncStorage`.
3. **Exact Wire Format & Cryptographic Compatibility:**
   - **Algorithm:** Ed25519 (RFC 8032) — deterministic signatures (no nonce-reuse vulnerability like ECDSA!).
   - **Private Key:** 32 random bytes (`Crypto.getRandomBytesAsync(32)`), stored as 64 lowercase hex chars in SecureStore.
   - **Public Key:** 32 bytes derived via `ed25519.getPublicKeyAsync(privBytes)`, sent as 64 lowercase hex chars (`^[0-9a-f]{64}$`) to `public.device_installations.public_key_hex`.
   - **Canonical Signed Message (UTF-8 via `TextEncoder`):**
     ```text
     bidal-push-pop-v1
     <challenge_id_uuid>
     <nonce_64_hex>
     <requester_user_id_uuid>
     <expo_push_token>
     <installation_id_uuid>
     ```
   - **Signature:** 64 raw bytes encoded as 128 lowercase hex chars (`^[0-9a-f]{128}$`).
   - **Server Verification:** Edge Function decodes `public_key_hex` (32 bytes) and `signature_hex` (64 bytes), reconstructs the exact canonical message from DB-fetched challenge fields + JWT `user.id`, and calls `crypto.subtle.verify('Ed25519', importedKey, sigBytes, msgBytes)`.
4. **Revocation, Rotation & Lost-Key Recovery:**
   - **Rotation:** Authenticated client signs `"bidal-key-rotate-v1\n" + installationId + "\n" + newPublicKeyHex + "\n" + timestamp` using the *old* private key → server verifies, replaces `public_key_hex`, increments `key_version`.
   - **Revocation:** Server sets `device_installations.revoked_at = now()` and deactivates linked `push_tokens`.
   - **Lost Key Recovery (e.g., Clear App Data / Android Reinstall):** Android reinstall also resets Firebase Installation ID → FCM issues a brand-new token `T_new`, which binds directly to the new `installation_id` with zero conflict. In the rare case `T_old` is somehow returned while Keystore was wiped, the app deletes/refreshes the FCM token or prompts re-login after previous account signs out.

---

## 5. Atomic Token Ownership Transfer Proof (Review B)

### Invariant to Prove
> **Theorem:** At no point in time after migration can two rows in `public.push_tokens` have `is_active = true` for the same `expo_push_token`, even under arbitrary concurrent registrations, transfers, refreshes, or attacks.

### Proof
1. **Engine-Level Backstop:** `CREATE UNIQUE INDEX uq_push_tokens_active_token ON public.push_tokens (expo_push_token) WHERE is_active = true;` makes it **physically impossible** for PostgreSQL to commit any transaction leaving two active rows for the same `expo_push_token` — regardless of code path (RPC, direct SQL, or old APK).
2. **Serialization & Deadlock Freedom:** All mutating RPCs acquire locks strictly in canonical ascending order:
   `L1 (User Advisory Lock, seed 2147000201)` → `L2 (Token Advisory Lock, seed 2147000101)` → `L3 (Challenge Row FOR UPDATE)` → `L4 (push_tokens Row)`.
   - **User A registering `T` + User B transferring `T` concurrently:** Both contend on `L2(T)`. One commits completely before the other begins reading `push_tokens`.
   - **Two users (B & C) attempting simultaneous transfers of `T`:** Both contend on `L2(T)`. Only the user holding `D_inst`'s private key passes Ed25519 signature verification; the loser cannot forge the signature. Even if B and C somehow both held valid keys on the same device, `L2(T)` serializes them so only the final committed owner is active (`count(is_active=true) === 1`).
   - **Remote attacker M attempting takeover:** Cannot sign with `D_inst`'s private key; blocked at signature verification (`403`) + 3-attempt challenge lock + `3/15m` per-user lock (`L1`) + `60s` per-token cooldown (`L2`).
   - **Token refresh (`T1 → T2`) during transfer:** `T1` and `T2` have distinct `L2` locks; `T2` registers cleanly under `D_inst` while `T1` transfer/deactivation completes independently without deadlock.
   - **Rollback atomicity:** If any step inside the PostgreSQL transfer RPC raises an error, the entire transaction (challenge consumption + old-owner deactivation + new-owner upsert) rolls back atomically.

---

## 6. Dispatch Reliability & Failure Analysis (Review C)

### Complete 9-Stage Lifecycle & Failure Matrix
1. **Notification Insertion:** PostgreSQL trigger (`messages`, `transactions`, `listings`) or `admin_send_notification_campaign` inserts into `public.notifications` (`push_status = 'pending'`) atomically inside the business transaction → **`public.notifications` IS the transactional outbox** (no duplicate outbox table required).
2. **Database Webhook:** `AFTER INSERT` webhook POSTs `{ record: { id } }` to `dispatch-push-webhook` (`verify_jwt: false`, constant-time `x-push-webhook-secret`).
3. **Worker Claim + Fencing Token:** Worker calls `public.service_claim_notification_for_dispatch(p_notification_id)` which atomically sets `push_status = 'processing'`, increments `dispatch_attempts`, generates a new `claim_token = gen_random_uuid()`, sets `last_dispatch_attempt_at = now()`, and returns the row (only if `created_at >= now() - 24h`, `dispatch_attempts < 3`, and `push_status = 'pending'` or lease expired `> 2m`).
4. **Expo API Request:** Fetches recipient preferences & **all** active tokens (`is_active = true`), chunks into batches of `<= 100`, sends with `priority: 'high'`, `sound: 'default'`, and type-specific `channelId`.
5. **Ticket Persistence:** Inserts **1 row per device** into `public.push_delivery_tickets (notification_id, push_token_id, expo_ticket_id, ticket_status, receipt_status)` and finalizes `public.notifications` using the fencing predicate: `WHERE id = $id AND claim_token = $claim_token`.
6. **Receipt Polling & `DeviceNotRegistered` Cleanup:** Scheduled poller (`poll-push-receipts`, every 15m) queries `push_delivery_tickets WHERE ticket_status = 'ok' AND receipt_status = 'pending' AND created_at <= now() - interval '15 minutes'` (chunks of `<= 1000` ticket IDs), calls `https://exp.host/--/api/v2/push/getReceipts`, updates `receipt_status`/`error_code`, and sets `push_tokens.is_active = false` for every `DeviceNotRegistered` token.

### Fencing Token: Exact Scope of Protection
- **What `claim_token` PROTECTS:**
  - Prevents a stalled/zombie Worker 1 (waking up after the 2-minute lease expired and Worker 2 already claimed the row) from overwriting Worker 2's `push_status`, `push_error`, or completion state in PostgreSQL!
- **What `claim_token` CANNOT Protect:**
  - **External HTTP side-effect in flight:** If Worker 1's outbound `fetch(EXPO_PUSH_ENDPOINT)` was still in flight when the 2m lease expired and Worker 2 ALSO called `fetch(EXPO_PUSH_ENDPOINT)`, Expo has no fencing awareness — both HTTP requests can succeed and deliver **2 OS pushes** (At-Least-Once ceiling).
  - **Mitigation:** Set an explicit `AbortController` timeout of **`15 seconds`** on the outbound Expo `fetch()` — well below the **`120-second`** lease window (8× safety margin) — making lease-expiry-while-in-flight virtually impossible under normal operation!

### Transactional Outbox Assessment
- **Separate Outbox Table:** **NOT needed** — `public.notifications` already shares the exact ACID transaction with all event producers.
- **Separate Dispatch Tickets Table (`public.push_delivery_tickets`):** **REQUIRED** — necessary to support multi-device accounts (1 notification → N device tickets/receipts) and granular per-device `DeviceNotRegistered` cleanup without bloating `public.notifications`.

---

## 7. Privacy & Notification Content Review (Review D)

| Check | Status | Requirement / Evidence |
| --- | --- | --- |
| **Android Lock-Screen Visibility** | **CONDITION (`P24-H01`)** | MUST use `AndroidNotificationVisibility.PRIVATE` (`2`) on all channels (`bidal-messages`, `bidal-default`) — **NEVER `PUBLIC`**. |
| **Generic Lock-Screen Payloads** | **PASS (Verified Live)** | `new_message` emits `'رسالة جديدة في بِدَال'` / `'لديك رسالة جديدة في المحادثة. افتح التطبيق لقراءتها.'` (zero message body, zero sender name). `listing_update` & `listing_status_change` emit generic Arabic status notices (zero listing title/price/contact). |
| **Admin Notices Privacy** | **PASS** | `admin-dashboard` composer explicitly warns against PII and restricts mass broadcast to `super_admin` with audit logging. |
| **Navigation Auth & Authz** | **PASS + Hardening** | `NotificationsProvider` navigates only when `status === 'authenticated'`; `chat/[id]` and `listings/[id]` enforce PostgreSQL RLS (cannot read another user's conversation even with a forged `conversationId`). **Condition:** verify notification belongs to current `auth.uid()` (via RLS `SELECT`) before navigating on cold-start tap so Account B tapping a stale OS notification from Account A gracefully ignores it instead of hitting an empty/forbidden chat screen. |

---

## 8. Object-by-Object Migration & Rollback Matrix (Review E)

| DB Object | Current Live Definition | Proposed Definition | Privileges & RLS | Existing Data & Old-App Compatibility | Rollback & Safety |
| --- | --- | --- | --- | --- | --- |
| **`public.device_installations`** | Does not exist | New table (`id`, `public_key_hex`, `algorithm`, `key_version`, `revoked_at`, `created_at`) | RLS enabled; `REVOKE ALL` from `PUBLIC, anon, authenticated`; `service_role` only | 100% additive; zero impact on old APKs | Tier-1: keep table (zero data loss). Tier-2 (separate approval): `DROP TABLE`. |
| **`public.push_token_ownership_challenges`** | Does not exist | New table (`id`, `requester_user_id`, `installation_id`, `expo_push_token`, `nonce_hash`, `attempts`, `expires_at`, `consumed_at`, `created_at`) | RLS enabled; `REVOKE ALL` from `PUBLIC, anon, authenticated`; `service_role` only | 100% additive; zero impact on old APKs | Tier-1: keep table. Tier-2: `DROP TABLE`. |
| **`public.push_delivery_tickets`** | Does not exist | New table (`id`, `notification_id`, `push_token_id`, `expo_ticket_id`, `ticket_status`, `receipt_status`, `error_code`, `created_at`, `checked_at`) | RLS enabled; `REVOKE ALL` from `PUBLIC, anon, authenticated`; `service_role` only | 100% additive; zero impact on old APKs | Tier-1: keep table (preserves delivery logs). Tier-2: `DROP TABLE`. |
| **`public.push_tokens`** | 8 cols, `UNIQUE (user_id, expo_push_token)`, owner RLS, 0 triggers, 0 rows | Add nullable `installation_id uuid` FK + `uq_push_tokens_active_token` (`WHERE is_active = true`) + non-destructive duplicate pre-check | Existing owner RLS preserved during rollout; direct `INSERT/UPDATE` revoked only *after* Phase 4 rollout | **Not 100% transparent to old APKs on shared devices (`P24-M02`):** old APK hits `23505` if another user holds `T` active (caught non-blockingly). | Tier-1: keep `uq_push_tokens_active_token` & `installation_id` (zero data loss, zero security regression). Tier-2: drop index/column with explicit security sign-off. |
| **`public.notifications`** | 12 cols, `push_status` check (4 values), 22 pending rows | Add `dispatch_attempts` (`DEFAULT 0`), `last_dispatch_attempt_at`, `claim_token uuid`; extend `push_status` check to include `'processing'`; add `idx_notifications_pending_dispatch` | Existing recipient RLS (`SELECT`/`UPDATE`) unchanged | Existing 22 pending rows remain valid (`dispatch_attempts = 0`, `claim_token = NULL`). | Tier-1: drop `idx_notifications_pending_dispatch` ONLY; keep columns & rows (zero data loss). Tier-2: drop columns + reset `'processing' -> 'pending'`. |
| **`public.enforce_notification_update_rules()`** | `SECURITY INVOKER`, `search_path = ''`, guards 10 columns + auto-fills `read_at` | Same `SECURITY INVOKER` + `search_path = ''`, guards all **13** immutable columns (+ `dispatch_attempts`, `last_dispatch_attempt_at`, `claim_token`) + preserves `read_at` auto-fill | Trigger on `public.notifications` unchanged | 100% backward-compatible for `is_read = true` updates from all app versions. | Tier-1: **MUST PRESERVE 13-column version** while columns exist. Tier-2: revert to 10-column version in the same TX that drops the 3 columns. |
| **New RPCs (`public.register_my_push_token`, `deactivate_my_push_token`, `service_*`)** | Do not exist | `SECURITY DEFINER`, owned by `postgres`, `search_path = ''`, `extensions.*` qualified, L1→L4 lock order | User RPCs: `authenticated` only; `service_*` RPCs: `service_role` only + runtime role guard; `anon`: ZERO | 100% additive. | Tier-1: `DROP FUNCTION` cleanly with zero data loss. |

---

## 9. Updated Measurable Test Matrix (14 Tests)

| # | Test Case | Measurable Pass Criterion |
| --- | --- | --- |
| **1** | Expo SDK 58 Hermes + `@noble/ed25519` + `expo-crypto` SHA-512 | Keypair generation + sign completes in `< 100ms` on Android Hermes with 0 runtime errors. |
| **2** | Deno Edge Runtime `crypto.subtle.verify('Ed25519')` | Verifies mobile-generated signature (`true`) and rejects 1-bit flipped signature/message (`false`). |
| **3** | Remote attacker takeover attempt | Attacker M without `D_inst` private key receives `403 INVALID_SIGNATURE`; User A remains `is_active = true`; `count(active for T) === 1`. |
| **4** | Offline sign-out A → B login on same Device D | PoP succeeds over HTTPS in `< 500ms`; A's row `is_active = false`; B's row `is_active = true`; `count(active for T) === 1`. |
| **5** | Clean online sign-out A → B login on Device D | `deactivate_my_push_token` completes before `signOut()`; B registers with `0` challenges. |
| **6** | Multi-device account (User A on Phone 1 + Phone 2) | Both tokens active; 1 notification creates `2` rows in `push_delivery_tickets`. |
| **7** | Replay / expired (>120s) / cross-user / 3-strike lockout | Returns `CHALLENGE_ALREADY_USED`, `CHALLENGE_EXPIRED`, `INVALID_CHALLENGE`, and persists `attempts = 3` + `consumed_at`. |
| **8** | 10 concurrent challenge requests (1 user, 10 distinct tokens) | Serialized via L1 lock: exactly `3` succeed, `7` fail with `P0001`, `0` deadlocks. |
| **9** | Duplicate webhook & concurrent sweeper | `service_claim_notification_for_dispatch` returns row to `1` worker and `null` to duplicate (`0` duplicate dispatches). |
| **10** | Stale zombie worker after 2m lease expiry | Stale `claim_token` `UPDATE` affects `0` rows; newer claim state untouched. |
| **11** | Async Expo Receipt `DeviceNotRegistered` on 1 of 2 phones | Poller updates only failed phone's ticket to `receipt_status = 'error'` and sets only that `push_token_id` to `is_active = false`. |
| **12** | Android lock-screen privacy check | Channel `lockscreenVisibility === AndroidNotificationVisibility.PRIVATE` (`2`); lock-screen text contains zero chat body or sender name. |
| **13** | Cold-start tap by Account B on stale Account A OS notification | RLS ownership check sees 0 rows → does not crash or expose Account A's chat. |
| **14** | Tier-1 Structural Rollback regression | `authenticated` `UPDATE notifications SET dispatch_attempts = 0, claim_token = gen_random_uuid()` raises `42501`; `uq_push_tokens_active_token` intact; `0` rows lost. |

---

## 10. Mandatory Conditions & Unresolved Blockers Before Implementation

1. **[Condition 1 — Privacy (`P24-H01`)]** Use `AndroidNotificationVisibility.PRIVATE` on all Android notification channels.
2. **[Condition 2 — Crypto Wiring (`P24-H02`)]** Configure `@noble/ed25519` with `expo-crypto` SHA-512 + `getRandomBytesAsync` and verify Ed25519 verification on live Supabase Deno Edge Runtime.
3. **[Condition 3 — Honest Security Claim (`P24-H03`)]** Document `expo-secure-store` + `@noble/ed25519` accurately as Keystore-encrypted-at-rest with JS-memory signing, using `SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
4. **[Condition 4 — Multi-Device & Fencing (`P24-M03`)]** Implement `public.push_delivery_tickets`, `claim_token` fencing, `15s` Expo HTTP timeout, and scheduled sweeper/receipt-poller.
5. **[Condition 5 — Rollback Safety]** Preserve the 13-column `enforce_notification_update_rules()` and `uq_push_tokens_active_token` in Tier-1 Structural Rollback.
6. **[External Blocker — Runtime Confirmation]** Remote Expo Dashboard **FCM V1 Service Account Key** presence will be conclusively proven only when `getExpoPushTokenAsync` succeeds on a physical Android device running the new EAS build.

---

## 11. Recommended Implementation Sequence (Upon Approval)

1. **Step 1 (Database Migration — Phase 3A):** Apply additive migration creating `device_installations`, `push_token_ownership_challenges`, `push_delivery_tickets`, `push_tokens.installation_id` + `uq_push_tokens_active_token`, `notifications` dispatch/fencing columns + 13-column trigger guard, and locked `SECURITY DEFINER` RPCs; run rolled-back PostgreSQL concurrency & security tests.
2. **Step 2 (Edge Functions & Secrets — Phase 3B):** Set `PUSH_WEBHOOK_SECRET`, deploy `verify-installation-push-registration` (`verify_jwt: true`, verifies Ed25519 via Deno Web Crypto), `dispatch-push-webhook` (`verify_jwt: false`, `x-push-webhook-secret`, `15s` timeout, `priority: 'high'`, multi-device tickets), and `poll-push-receipts` / sweeper; configure Supabase Database Webhook on `public.notifications` `INSERT`.
3. **Step 3 (Mobile App — Phase 4):** Install `expo-secure-store@~58.0.4` (via `@expo/agent-cli install`) and `@noble/ed25519`, add `expo-secure-store` plugin to `app.json` (and deduplicate Google Sign-In plugin), implement `installationKeyService`, pre-`signOut` token deactivation, `PRIVATE` Android channels, and cold-start tap guard.
4. **Step 4 (EAS Build & Physical Android Verification — Phase 5):** Build fresh Android APK via EAS, run all 14 verification tests on physical Android hardware (Foreground, Background, Terminated, Shared Device A→B, Multi-Device, Admin Broadcast).

---

### **FINAL DECISION: APPROVED WITH CONDITIONS**
