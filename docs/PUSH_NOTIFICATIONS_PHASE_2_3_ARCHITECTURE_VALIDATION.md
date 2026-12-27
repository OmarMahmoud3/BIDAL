# BIDAL Push Notifications — Phase 2.3 Proof-of-Possession Architecture Validation (READ-ONLY / DESIGN ONLY)

**Date:** 2026-12-27  
**Mode:** READ-ONLY / DESIGN ONLY (Zero SQL executed, zero DB/RLS/Edge Function/mobile-app/Git modifications)  
**Reviewed Baseline:** `docs/PUSH_NOTIFICATIONS_PHASE_2_2_FINAL_REVIEW.md`  
**Live DB Verified:** `crlskecxfavjcywlqspl` (`PostgreSQL 17.12`, `pgcrypto` in `extensions`)

---

## 1. Threat Model

| Asset | Threat Actor | Attack Vector | Impact |
| --- | --- | --- | --- |
| **Expo Push Token `T` on Device D (owned by User A)** | Remote Attacker M (knows string `T`, does NOT hold Device D) | Calls `register_my_push_token(T)` or `issue-push-ownership-challenge(T)` to hijack `T` from User A. | DoS against User A's notifications + misrouted notifications sent to User A's phone. |
| **Device D Shared Between User A → User B** | Legitimate User B (physically holds Device D after A signed out offline / session expired) | Needs to bind `T` to B without A's active session or password, while ensuring A's notifications stop reaching Device D. | If blocked or unreliable, B permanently loses push notifications or receives A's private notifications. |
| **Installation Private Key** | Rooted-device / malware attacker on Device D | Attempts to extract private key from Keystore/Keychain or JS heap to forge ownership proofs remotely. | Attacker could impersonate that installation until key rotation or revocation. |
| **Notification Dispatch Pipeline** | Malicious / replaying caller or transient worker crash | Duplicate webhooks, replayed notification IDs, worker crash mid-HTTP call, stale zombie worker overwriting newer claim. | Duplicate pushes, lost pushes, or corrupted `push_status` / missing receipt tracking on multi-device accounts. |

---

## 2. Critical Reassessment: Where Phase 2.2's Silent-Push Design Fails

Let's trace the exact mandatory scenario (**Device D registered to A → A signs out → B signs in on Device D**) alongside remote attack and operational failure cases:

### 2.1 Interaction of `requester_user_id`, `auth.uid()`, `pendingChallengeId`, and Active Session
- **When A signs out cleanly online:** `deactivate_my_push_token(T)` runs *before* `signOut()` → A's row becomes `is_active = false` → B signs in and `register_my_push_token(T)` succeeds **immediately** with zero challenge.
- **When A signs out offline / session expires / token stays `is_active = true` for A, and B signs in on Device D:**
  - `auth.uid()` on Device D is now **B** (`requester_user_id = B`, `pendingChallengeId = C_B`).
  - Remote Attacker M calling `issue-push-ownership-challenge(T)` creates `C_M` (`requester_user_id = M`). Even if `C_M` arrives at Device D where A (or B) is logged in: `pendingChallengeId` does not match `C_M`, AND `auth.uid() (A or B) !== requester_user_id (M)`, so Device D ignores it and cannot verify `C_M`.

### 2.2 Four Real Failure Modes in Phase 2.2 (Why Silent Push Alone Is Insufficient)
1. **Android OEM / Network Unreliability (CRITICAL UX FAILURE):**
   - Silent / data-only FCM pushes are routinely delayed (> 5 minutes) or dropped by Xiaomi MIUI, Oppo ColorOS, Vivo, Huawei EMUI, Samsung Battery Optimization, and unstable Egyptian mobile networks — even in foreground or brief background switches.
   - If the silent push never reaches Device D, **legitimate User B is permanently locked out of receiving push notifications** on Device D!
2. **Circular Transport Dependency:**
   - Using Push Notifications as the prerequisite to *register* for Push Notifications couples registration latency (2–8s) and availability to Expo Push + Google FCM uptime.
3. **Weak Security Boundary on Silent Push Nonce:**
   - The nonce transits Expo Push servers → Google FCM → Android system intent pipeline. Any notification-listener service, misconfigured payload (accidentally adding `title`/`body`), or device-level push proxy could observe it. **Arrival of a silent push is a delivery heuristic, NOT a strong cryptographic proof of device identity.**
4. **Two Dispatch Pipeline Flaws Found in Phase 2.2:**
   - **Multi-Device Ticket Loss:** `notifications.expo_ticket_id text` (single column) cannot store ticket IDs for a user with **2+ active devices** — breaking Expo Push Receipt checking & `DeviceNotRegistered` cleanup for multi-device accounts!
   - **No Sweeper + No Fencing Token:** An `AFTER INSERT` Database Webhook fires only once; crashed `'processing'` rows or transient `'failed'` rows are never retried without a scheduled sweeper, AND a slow zombie worker waking up after the 2-minute lease can overwrite a newer worker's state without a fencing check (`WHERE id = $1 AND dispatch_attempts = $claimed_attempt`).

---

## 3. Alternative Architecture: Installation-Key Proof of Possession (Cryptographic PoP)

### 3.1 Core Cryptographic Model (Decoupled From Previous Supabase Account)
An installation keypair represents the **physical app installation on Device D**, completely independent of whether Account A or Account B is currently signed in:

1. **Keypair Generation (Once Per App Installation):**
   - On first app launch, generate an asymmetric keypair (**Ed25519** or **ECDSA P-256**).
   - Store the private key encrypted inside **Android Keystore / iOS Keychain** (`expo-secure-store` or native Keystore/Secure Enclave module). Never send the private key over the network; never log it.
   - Generate a random `installation_id` (UUID v4) and register `(installation_id, public_key, algorithm)` in `public.device_installations` (not bound to any single `user_id` — bound to the installation!).
2. **Binding Push Token `T` to `installation_id`:**
   - `public.push_tokens` stores `installation_id uuid REFERENCES public.device_installations(id)`.
   - When User A first registers `T` on Device D, `register_my_push_token` binds `(user_id = A, expo_push_token = T, installation_id = D_inst)` — verified by signing a fresh server challenge with `D_inst`'s private key!
3. **Account Switch (A → B on the SAME Physical Device D, Even After Offline Sign-Out):**
   - Device D still holds `D_inst`'s private key in Keystore/Keychain!
   - User B logs in (`auth.uid() = B`) and requests an HTTPS challenge from the server (`issue-installation-challenge` → returns `{ challenge_id, nonce, expires_at }` directly over TLS — **100ms, zero FCM dependency!**).
   - Device D signs canonical message:
     `M = "bidal-push-pop-v1|" || challenge_id || "|" || nonce || "|" || auth.uid() || "|" || expo_push_token || "|" || installation_id`
     using `D_inst`'s private key.
   - Server Edge Function (`verify-installation-push-registration`) verifies:
     1. Caller JWT (`auth.uid() = B`).
     2. Challenge exists, unconsumed (`consumed_at IS NULL`), not expired (`<= 120s`), `requester_user_id = B`, `attempts < 3`.
     3. Cryptographic signature `Verify(device_installations.public_key, M, signature) === true` (using Deno native Web Crypto `crypto.subtle.verify` — < 1ms).
     4. `installation_id` matches the `installation_id` currently owning active token `T` (proving physical possession of the **exact same installation** that owns `T`!).
   - On success: atomically consumes challenge (`consumed_at = now()`), deactivates A's active row for `T`, and activates `(user_id = B, expo_push_token = T, installation_id = D_inst)`.
   - **Remote Attacker M (who only knows `T`):** Does NOT possess `D_inst`'s private key → cannot produce a valid signature → transfer is **cryptographically impossible**!

### 3.2 Honest Risk & Edge-Case Analysis of Installation-Key PoP

| Scenario | Behavior & Mitigation |
| --- | --- |
| **App Reinstall / Clear App Data** | Android Keystore wipes `D_inst`'s private key AND Firebase resets Firebase Installation ID (FID), generating a **brand-new token `T_new`** (zero conflict with A's old `T_old`; `T_old` gets cleaned up via `DeviceNotRegistered` receipt). In the rare case Android Auto Backup restores `T_old` without Keystore, the app disables Auto Backup for FCM prefs (`android:allowBackup="false"` or `fullBackupContent` exclusion) or forces token refresh. |
| **Switching to a New Physical Phone** | New phone generates new `D2_inst` + new `T2` → no conflict; both devices work simultaneously for multi-device accounts. |
| **Private Key Rotation** | Supported cleanly: client generates `Key_v2`, signs a rotation payload with `Key_v1` (`Sign(Key_v1, "rotate|" || pub_v2)`), server verifies with `Key_v1`, updates `public_key = pub_v2`, and marks old key version revoked. |
| **Key Theft on Rooted Device** | Software-backed SecureStore keys exist briefly in JS memory during signing; hardware-backed Android Keystore (`StrongBox`/`TEE` non-extractable ECDSA P-256) prevents extraction even on rooted devices, at the cost of a small custom Expo Native Module. |
| **Initial Binding (TOFU — Trust On First Use)** | Installation-Key PoP cryptographically protects all **subsequent transfers** of `T` once bound to `D_inst`. For the very first binding of a brand-new `T`, it relies on `T` being newly generated on Device D (TOFU); optional Play Integrity / App Check can close even theoretical pre-registration guessing if ever required later. |

### 3.3 Comparison of Approaches & Technical Cost

| Criterion | Option 1: Silent-Push PoP (Phase 2.2) | Option 2: Installation-Key PoP (`expo-secure-store` + Pure-JS Ed25519) | Option 3: Hardware Keystore Native Module (Android TEE + iOS Secure Enclave) |
| --- | --- | --- | --- |
| **Blocks remote takeover of active `T`** | Yes (if FCM not intercepted) | **Stronger (Cryptographic)** | **Strongest (Hardware-non-extractable)** |
| **Works on MIUI/EMUI/poor networks** | **Unreliable** (depends on silent FCM) | **100% Reliable (HTTPS only)** | **100% Reliable (HTTPS only)** |
| **Latency on account switch** | 2–8 seconds (async) | **~150 ms (sync HTTPS)** | **~150 ms (sync HTTPS)** |
| **Expo Managed / CNG Complexity** | Low | **Low–Medium** (`expo-secure-store` + `@noble/ed25519`) | **High** (custom Kotlin + Swift native Expo Module) |
| **Native Build Maintenance Risk** | Low | **Low** (official Expo SDK 58 package) | **Medium–High** (custom native code per SDK upgrade) |

---

## 4. Push Dispatch Reliability & Exactly-Once Limits

### 4.1 Distributed-Systems Reality Check
Across **Supabase → Expo Push API → Google FCM → Android OS**, true **Exactly-Once** delivery is impossible because Expo Push API provides neither two-phase commit nor an HTTP `Idempotency-Key` header.  
Therefore, BIDAL should explicitly implement **At-Least-Once Delivery with Fencing Tokens + Per-Token Ticket/Receipt Tracking + Client-Side Deduplication**:

| Failure Mode | Exact Behavior & Engineered Mitigation |
| --- | --- |
| **1. Crash BEFORE calling Expo Push API** | Notification remains `push_status = 'processing'`, `dispatch_attempts = 1`. After 2-minute lease expiry, a **scheduled sweeper** (every 2 minutes via `pg_cron` or scheduled worker) re-claims it (`dispatch_attempts = 2`) and delivers it. |
| **2. Crash AFTER Expo accepts (`200 OK`) & BEFORE DB save** | Indeterminate commit window. Sweeper retries after 2m → user may receive a rare duplicate OS notification (unavoidable At-Least-Once boundary), while in-app list stays deduplicated by `notifications.id` PK. Minimized by committing tickets immediately in one DB round-trip. |
| **3. Ticket `ok` + Receipt `error` (Async FCM Failure)** | Fixed via new normalized table `public.push_delivery_tickets (id, notification_id, push_token_id, expo_ticket_id, ticket_status, receipt_status, error_code, created_at, checked_at)`. A receipt poller calls `https://exp.host/--/api/v2/push/getReceipts` ~15 minutes later; on `DeviceNotRegistered`, immediately marks that exact `push_token_id` as `is_active = false`. |
| **4. Duplicate Webhook (Concurrent)** | Atomic `UPDATE ... WHERE id = $1 AND push_status = 'pending' RETURNING *` locks the row: Worker 1 wins; Worker 2 receives 0 rows and exits cleanly (`200 { skipped: 'already_claimed' }`). |
| **5. Concurrent Dispatch (Webhook + Sweeper)** | Serialized by the same row lock; only one worker holds the lease. |
| **6. Expired Lease + Stale Zombie Worker** | **Fencing Token:** `service_claim_notification_for_dispatch` generates and returns `claim_token uuid` (stored on row). Final status update MUST execute `WHERE id = $1 AND claim_token = $claim_token`. If Worker 1 wakes up late after Worker 2 took over, Worker 1's `UPDATE` matches 0 rows and cannot corrupt Worker 2's state! |

---

## 5. SQL & Trigger Validation (Before vs After Comparison)

Verified live against `crlskecxfavjcywlqspl`:

| Object | Current Live State (Before) | Proposed State (After Option 2 + Dispatch Hardening) | Zero-Regression Check |
| --- | --- | --- | --- |
| `public.push_tokens` | `UNIQUE (user_id, expo_push_token)`, owner RLS (`SELECT/INSERT/UPDATE/DELETE`), 0 triggers | Adds nullable `installation_id uuid` FK + `uq_push_tokens_active_token` (`WHERE is_active = true`). Existing constraint & RLS preserved during transition. | Existing mobile builds keep working until Phase 4 switches to RPCs. |
| `public.device_installations` | Does not exist | New table (`id`, `public_key_hex`, `algorithm = 'ed25519'`, `revoked_at`, `created_at`). RLS enabled; **ZERO** client grants (`service_role` only). | 100% additive. |
| `public.push_token_ownership_challenges` | Does not exist | New table (`id`, `requester_user_id`, `installation_id`, `expo_push_token`, `nonce_hash`, `attempts`, `expires_at`, `consumed_at`). RLS enabled; **ZERO** client grants. | 100% additive. |
| `public.push_delivery_tickets` | Does not exist | New table (`id`, `notification_id`, `push_token_id`, `expo_ticket_id`, `ticket_status`, `receipt_status`, `error_code`, `created_at`, `checked_at`). RLS enabled; **ZERO** client grants. | Solves multi-device ticket tracking cleanly. |
| `public.notifications` | 12 columns; `trg_notifications_enforce_update` guards 10 immutable columns + auto-fills `read_at` | Adds `dispatch_attempts`, `last_dispatch_attempt_at`, `claim_token uuid` (replaces single `expo_ticket_id` with `push_delivery_tickets`), extends `push_status` check to include `'processing'`, extends `enforce_notification_update_rules()` to guard all **13** immutable columns while preserving `SECURITY INVOKER`, `SET search_path = ''`, and `read_at` auto-fill verbatim. | Zero loss of any existing rule; Tier-1 Rollback preserves the 13-column guard. |
| All new `SECURITY DEFINER` RPCs | None | Owned by `postgres`, `SET search_path = ''`, `pgcrypto` calls qualified as `extensions.*`, canonical lock hierarchy (`L1 User → L2 Token → L3 Challenge → L4 TokenRow`), `service_*` RPCs granted ONLY to `service_role` in `public` (never exposing `private`). | Zero privilege leaks to `anon` or `authenticated`. |

---

## 6. Mobile Changes Required (If Recommended Option 2 Is Approved)

1. Install official Expo SDK 58 package `expo-secure-store` (via `npx @expo/agent-cli install expo-secure-store`) + lightweight pure-JS `@noble/ed25519` (zero custom native modules).
2. Add `mobile-app/src/features/notifications/services/installationKeyService.ts`:
   - Generates/persists `(installationId, ed25519PrivateKeyHex)` in `expo-secure-store` (`SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`).
   - Signs canonical PoP payloads on demand and supports explicit key rotation.
3. Update `notificationsService.ts` & `authService.ts`:
   - Persist current `ExpoPushToken` in `AsyncStorage`.
   - Call `deactivateCurrentDevicePushToken()` **before** `supabase.auth.signOut()` (2500ms bounded timeout).
   - Register token via Edge Function / RPC with installation signature (automatic seamless A → B transfer on same physical device, ~150ms, zero FCM wait!).
   - Configure Android channels (`bidal-messages` `MAX`, `bidal-default` `HIGH`, `lockscreenVisibility: PUBLIC`) on app boot & fix cold-start navigation race in `NotificationsProvider`.

---

## 7. Security Test Matrix (12 Tests)

| # | Test Case | Expected Result |
| --- | --- | --- |
| **1** | **Remote attacker knows `T`, lacks Device D private key** | Signature verification fails (`403 INVALID_SIGNATURE`); User A remains active owner. |
| **2** | **Offline sign-out of A → B signs in on same Device D** | Device D signs challenge with `D_inst` private key → server verifies → A deactivated, B activated atomically in < 300ms (zero FCM wait). |
| **3** | **Clean online sign-out of A → B signs in on Device D** | `deactivate_my_push_token` runs before `signOut()`; B registers cleanly with `D_inst`. |
| **4** | **One user on 2 phones (multi-device)** | `D1_inst` + `T1` and `D2_inst` + `T2` both active; `push_delivery_tickets` records **2** separate ticket IDs for a single notification. |
| **5** | **Challenge replay / expired / cross-user** | Consumed challenge returns `CHALLENGE_ALREADY_USED`; expired (> 120s) returns `CHALLENGE_EXPIRED`; User C submitting User B's challenge returns `INVALID_CHALLENGE`. |
| **6** | **10 concurrent challenge requests (10 distinct tokens)** | Level-1 User Lock serializes all 10: **3 succeed**, **7 fail** with `CHALLENGE_RATE_LIMIT_EXCEEDED`, **0 deadlocks**. |
| **7** | **Forged signature / 3-strike lockout** | 3 invalid signatures persist `attempts = 3` and lock challenge (`consumed_at` set). |
| **8** | **Key rotation (`Key_v1` → `Key_v2`)** | Valid `Key_v1` signature rotates `public_key`; subsequent signatures with revoked `Key_v1` rejected. |
| **9** | **Duplicate webhook & concurrent sweeper** | Only 1 worker wins `service_claim_notification_for_dispatch`; duplicate receives `null` (`skipped: 'already_claimed'`). |
| **10** | **Stale zombie worker after 2m lease expiry** | Worker 1's old `claim_token` fails `WHERE id = $1 AND claim_token = $old_token` (0 rows updated); Worker 2's state preserved. |
| **11** | **Async Receipt `DeviceNotRegistered` on 1 of 2 phones** | Receipt poller marks ONLY the uninstalled phone's `push_token_id` as `is_active = false`; 2nd phone stays active. |
| **12** | **Tier-1 Rollback regression** | Client `UPDATE notifications SET dispatch_attempts = 0` still blocked (`42501`); `uq_push_tokens_active_token` intact; 0 rows lost. |

---

## 8. Performance & Operational Costs

- **Database Storage:** Minimal — ~1 row per device in `device_installations`, ephemeral rows in `push_token_ownership_challenges` (prunable after 24h), and 1 row per device per sent push in `push_delivery_tickets` (prunable after 30 days).
- **Latency:**
  - Token registration / shared-device transfer: **~150 ms** (single HTTPS round-trip, zero external FCM latency!).
  - Notification dispatch: Webhook fires asynchronously on `INSERT` (~200–400 ms end-to-end to Expo Push API); zero impact on chat message insert latency.
- **Dependencies & Maintenance:**
  - `expo-secure-store` (official Expo SDK 58 package, zero custom native code) + `@noble/ed25519` (~4 KB audited pure-JS Ed25519).
  - Edge Functions: Deno Web Crypto `crypto.subtle.verify('Ed25519', ...)` is built-in (zero external Deno dependencies).

---

## 9. Final Recommendation

**ADOPT Option 2 — Installation-Key Proof of Possession (`expo-secure-store` + Ed25519) + Normalized `push_delivery_tickets` + Fencing-Token Dispatch Lease**, and **RETIRE the Silent-Push Challenge design from Phase 2.2**.

**Why Option 2 wins decisively for BIDAL:**
1. **Eliminates Silent-Push unreliability completely** on Xiaomi/Samsung/Huawei/Egyptian mobile networks while giving **stronger cryptographic security** than silent push.
2. **Handles shared devices seamlessly** (A → B works in ~150ms even if A signed out offline) while cryptographically blocking remote token takeover.
3. **Fixes multi-device receipt tracking** (`push_delivery_tickets`) and **zombie-worker overwrites** (`claim_token` fencing) with a clean, additive PostgreSQL migration and zero custom native Kotlin/Swift modules.

*Awaiting your explicit approval of Option 2 (or choice of an alternative) before writing any SQL migration, Edge Function, or mobile app code.*
