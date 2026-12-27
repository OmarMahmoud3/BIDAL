# BIDAL Push Notifications — Phase 2 Architecture & Security Design Review

**Date:** 2026-12-27  
**Mode:** DESIGN & SECURITY REVIEW ONLY (Zero SQL executed, zero files/Edge Functions/RLS modified)  
**Target:** `mobile-app/` + Supabase (`crlskecxfavjcywlqspl`)  
**Prerequisite:** Phase 1 FCM V1 local setup verified (`docs/FCM_V1_SETUP_VERIFICATION.md`).

---

## A. Push Token Ownership Architecture

### A.1 Audit of Current `public.push_tokens` Schema & Gaps
Verified from live PostgreSQL metadata (`crlskecxfavjcywlqspl`):
- **Existing Indexes:**
  - `push_tokens_pkey` (`id`)
  - `push_tokens_user_token_unique`: `UNIQUE (user_id, expo_push_token)`
  - `idx_push_tokens_user_active`: `ON (user_id) WHERE is_active = true`
- **Existing RLS:** Owner-only (`auth.uid() = user_id`) for `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
- **Identified Gaps:**
  1. `UNIQUE (user_id, expo_push_token)` allows **two different users** to simultaneously have `is_active = true` for the exact same `expo_push_token` (shared Android device).
  2. `deactivateCurrentDevicePushToken()` in `mobile-app` runs *after* `status === 'unauthenticated'`, when `auth.getUser()` is already `null`, so sign-out never deactivates the token.
  3. `lastRegisteredToken` is stored only in RAM (lost on app restart).
  4. Concurrent registration calls on app launch/resume have no per-token serialization lock.

### A.2 Database-Level Exclusive Active Token Invariant
Add a **partial unique index** (100% additive; preserves existing `UNIQUE (user_id, expo_push_token)` and multi-device support per user):
```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tokens_active_token
  ON public.push_tokens (expo_push_token)
  WHERE is_active = true;
```
- **Multi-device support per user:** Preserved — one `user_id` can hold multiple `is_active = true` rows with distinct `expo_push_token` values.
- **Exclusive device ownership:** Guaranteed at the PostgreSQL engine level — an `expo_push_token` can **never** be active for two users at once.

### A.3 RPC Designs (`SECURITY DEFINER`, `SET search_path = ''`)
1. **`public.register_my_push_token(p_expo_push_token text, p_platform text, p_device_name text DEFAULT NULL)`**
   - Verifies `auth.uid() IS NOT NULL` (`42501`).
   - Validates token format against `^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$` (`22023`), platform in `('android', 'ios', 'web')`, and trims `device_name` to `<= 120` chars.
   - **Race-condition serialization:** Acquires a deterministic per-token transaction advisory lock:
     `PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 0));`
   - **Ownership transfer:** Deactivates any other user's active row holding `v_token`:
     `UPDATE public.push_tokens SET is_active = false, updated_at = now() WHERE expo_push_token = v_token AND user_id <> v_uid AND is_active = true;`
   - **Idempotent upsert for caller:** `INSERT ... ON CONFLICT (user_id, expo_push_token) DO UPDATE SET is_active = true, platform = ..., device_name = ..., last_used_at = now(), updated_at = now()`.
   - Because of the per-token advisory lock, concurrent logins/registrations serialize cleanly without `23505` unique-constraint race failures.

2. **`public.deactivate_my_push_token(p_expo_push_token text)`**
   - Verifies `auth.uid() IS NOT NULL` (`42501`).
   - Acquires per-token advisory lock and sets `is_active = false, updated_at = now()` strictly `WHERE user_id = auth.uid() AND expo_push_token = v_token AND is_active = true`.
   - Returns `boolean` indicating whether an active token was deactivated.

### A.4 Mobile Client Token Lifecycle (Phase 4 Preview)
- **Reliable local persistence:** Persist registered token in `AsyncStorage` (`bidal.push_token.current`) so opt-out and sign-out work reliably even after a cold restart.
- **Pre-SignOut deactivation:** Invoke `await deactivateCurrentDevicePushToken()` **before** `supabase.auth.signOut()` inside `signOutUser()` (`mobile-app/src/features/auth/services/authService.ts:300`) with a bounded timeout (`2500ms`) so sign-out still succeeds offline while ensuring deactivation happens while the JWT is still valid.
- **Token rotation listener:** Subscribe to `Notifications.addPushTokenListener` in `NotificationsProvider` to re-run `register_my_push_token` if FCM rotates the token.

---

## B. Database Webhook Architecture (Automatic Server-Side Dispatch)

### B.1 `verify_jwt` Compatibility Analysis
- Existing `send-push-notification` is deployed with **`verify_jwt: true`**.
- Supabase Database Webhooks (`pg_net` HTTP POST from PostgreSQL on `INSERT` into `public.notifications`) do **not** carry a user JWT. Sending a webhook to a `verify_jwt: true` function fails with `401 Invalid JWT` at the gateway unless you embed a long-lived `service_role` JWT in the webhook config (which is **discouraged** because leaking it grants full DB admin bypass).
- **Recommended Design:** Deploy a dedicated internal Edge Function **`dispatch-push-webhook`** with **`verify_jwt: false`** (`--no-verify-jwt`), protected strictly by:
  1. A high-entropy 32-byte random secret `PUSH_WEBHOOK_SECRET` stored **only** in Supabase Edge Function Secrets (never in `mobile-app/`, `admin-dashboard/`, Git, or `NEXT_PUBLIC_*`).
  2. Header `x-push-webhook-secret` verified using constant-time byte-by-byte comparison (`timingSafeEqual`).
  3. Zero browser/client CORS (`Access-Control-Allow-Origin` omitted — server-to-server only).
  4. Existing `send-push-notification` (`verify_jwt: true`) remains untouched during rollout for zero-downtime migration, and can be retired once webhook dispatch is verified.

### B.2 Zero-Trust Payload Verification & Atomic Duplicate-Dispatch Prevention
- The webhook sends `{ "type": "INSERT", "table": "notifications", "schema": "public", "record": { "id": "<uuid>", ... } }`.
- **Zero trust in webhook body:** The Edge Function extracts **only** `record.id` (strict UUID validation) and ignores `record.recipient_id`, `record.title`, and `record.body`.
- **Atomic Claim-Before-Send (Duplicate & Replay Protection):**
  - Extend `public.notifications` additively with:
    - `push_status` allowed values: `('pending', 'processing', 'sent', 'skipped', 'failed')`
    - `dispatch_attempts integer NOT NULL DEFAULT 0`
    - `last_dispatch_attempt_at timestamptz NULL`
    - `expo_ticket_id text NULL`
  - Call an internal helper RPC `private.claim_notification_for_dispatch(p_notification_id uuid)` (or atomic service-role `UPDATE ... RETURNING *`):
    - Claims the row ONLY when:
      - `id = p_notification_id`
      - `created_at >= now() - interval '24 hours'` (blocks stale replays)
      - `dispatch_attempts < 3` (caps retry storms)
      - `push_status = 'pending'` OR (`push_status = 'processing' AND last_dispatch_attempt_at < now() - interval '2 minutes'`) (recovers crashed workers without double-sending active ones)
    - Atomically sets `push_status = 'processing'`, increments `dispatch_attempts`, and sets `last_dispatch_attempt_at = now()`, returning `id, recipient_id, type, title, body, data` directly from PostgreSQL.
  - If 0 rows are returned (duplicate webhook, replay, or already sent), the Edge Function immediately responds `200 { ok: true, skipped: "already_claimed" }`.

### B.3 Failure Handling, Batching & Independence from Sender Device
- Because the trigger fires on `INSERT` into `public.notifications` inside Supabase:
  - Works even if the sender's phone disconnects immediately after sending a message.
  - Automatically dispatches `new_message`, `listing_update`, `listing_status_change`, **and** Admin Dashboard `admin_notice` campaigns.
- Expo Push API payload includes `priority: 'high'`, `sound: 'default'`, and type-specific `channelId` (`bidal-messages` for `new_message`, `bidal-default` for others), chunked to `<= 100` tokens per HTTP call.
- On transient HTTP `5xx` or network error: sets `push_status = 'failed'`, records `push_error`, and allows bounded retry (`dispatch_attempts < 3`).
- On `DeviceNotRegistered` ticket error: immediately sets `push_tokens.is_active = false`.

---

## C. Security Review

| Control | Analysis | Design Guarantee |
| --- | --- | --- |
| **RPC Privileges & `search_path`** | Both `register_my_push_token` and `deactivate_my_push_token` use `SECURITY DEFINER SET search_path = ''`, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE TO authenticated` only. | Prevents search-path hijacking and blocks `anon` completely. |
| **Token / Recipient Spoofing** | Clients can **never** pass `user_id` or `recipient_id`; RPCs strictly bind `auth.uid()`. `public.notifications` has zero client `INSERT` grants and `trg_notifications_enforce_update` blocks modifying anything except `is_read`/`read_at`. | Impossible for a client to forge a notification or target another user. |
| **Cross-Account Token Leakage** | Enforced by `uq_push_tokens_active_token` + per-token advisory lock + cross-user deactivation inside `register_my_push_token` + pre-signOut deactivation. | User B signing in on User A's phone cannot receive User A's pushes. |
| **Direct Table Writes Bypass** | Existing `push_tokens` RLS (`auth.uid() = user_id`) stays enabled. Additionally, `uq_push_tokens_active_token` prevents any direct `INSERT`/`UPDATE` from creating a duplicate active token. We recommend revoking direct `INSERT`/`UPDATE` on `push_tokens` from `authenticated` (keeping `SELECT`/`DELETE`) once the mobile app uses the new RPCs in Phase 4. | Prevents bypassing token ownership transfer logic. |
| **Webhook Authentication** | `x-push-webhook-secret` constant-time verified against `PUSH_WEBHOOK_SECRET`; wrong or missing secret returns `401 Unauthorized` before touching DB. | Prevents external callers from triggering dispatch. |
| **Rate Limiting & Abuse** | Atomic `dispatch_attempts < 3` cap per notification + existing chat/admin campaign rate limits + 24h freshness window. | Prevents replay amplification and Expo Push API quota exhaustion. |
| **Lock-Screen Privacy** | `private.notify_on_new_message()` emits generic Arabic text without private chat content. | Preserved untouched. |

---

## D. Proposed Additive SQL Migration (FOR REVIEW — NOT EXECUTED)

**Proposed filename:** `supabase/migrations/20261227010000_harden_push_token_ownership_and_dispatch_state.sql`

```sql
-- ============================================================================
-- BIDAL Push Notifications — Phase 2: Token Ownership & Dispatch State
-- Migration: 20261227010000_harden_push_token_ownership_and_dispatch_state.sql
--
-- Scope (100% additive; preserves all existing tables, RLS, and triggers):
--   1. Enforce single active owner per expo_push_token (partial unique index)
--   2. Atomic RPCs: public.register_my_push_token & public.deactivate_my_push_token
--   3. Additive dispatch tracking columns on public.notifications
--   4. Extend public.enforce_notification_update_rules for new columns
-- ============================================================================

-- 1. Clean any hypothetical duplicate active tokens before adding partial unique index
WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY expo_push_token
      ORDER BY updated_at DESC, created_at DESC, id DESC
    ) AS rn
  FROM public.push_tokens
  WHERE is_active = true
)
UPDATE public.push_tokens pt
SET is_active = false, updated_at = pg_catalog.now()
FROM ranked r
WHERE pt.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tokens_active_token
  ON public.push_tokens (expo_push_token)
  WHERE is_active = true;

-- 2. RPC: public.register_my_push_token (race-safe ownership claim)
CREATE OR REPLACE FUNCTION public.register_my_push_token(
  p_expo_push_token text,
  p_platform text,
  p_device_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text := pg_catalog.btrim(COALESCE(p_expo_push_token, ''));
  v_platform text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_platform, '')));
  v_device text := NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_device_name, '')), 120), '');
  v_row public.push_tokens%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$' THEN
    RAISE EXCEPTION 'INVALID_PUSH_TOKEN: Malformed Expo push token.'
      USING ERRCODE = '22023';
  END IF;

  IF v_platform NOT IN ('android', 'ios', 'web') THEN
    RAISE EXCEPTION 'INVALID_PLATFORM: Unsupported platform.'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent claims for the same physical device token
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 0));

  -- Transfer ownership: deactivate this token on any previous account
  UPDATE public.push_tokens
  SET
    is_active = false,
    updated_at = pg_catalog.now()
  WHERE expo_push_token = v_token
    AND user_id <> v_uid
    AND is_active = true;

  -- Activate / upsert for the authenticated user
  INSERT INTO public.push_tokens (
    user_id,
    expo_push_token,
    platform,
    device_name,
    is_active,
    last_used_at,
    updated_at
  )
  VALUES (
    v_uid,
    v_token,
    v_platform,
    v_device,
    true,
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT ON CONSTRAINT push_tokens_user_token_unique
  DO UPDATE SET
    platform = EXCLUDED.platform,
    device_name = EXCLUDED.device_name,
    is_active = true,
    last_used_at = pg_catalog.now(),
    updated_at = pg_catalog.now()
  RETURNING * INTO v_row;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'is_active', v_row.is_active,
    'platform', v_row.platform,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_my_push_token(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_my_push_token(text, text, text)
  TO authenticated;

-- 3. RPC: public.deactivate_my_push_token (owner-only deactivation)
CREATE OR REPLACE FUNCTION public.deactivate_my_push_token(
  p_expo_push_token text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_token text := pg_catalog.btrim(COALESCE(p_expo_push_token, ''));
  v_updated integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF v_token = '' THEN
    RETURN false;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 0));

  UPDATE public.push_tokens
  SET
    is_active = false,
    updated_at = pg_catalog.now()
  WHERE user_id = v_uid
    AND expo_push_token = v_token
    AND is_active = true;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_my_push_token(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_my_push_token(text)
  TO authenticated;

-- 4. Additive dispatch state columns on public.notifications
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dispatch_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_dispatch_attempt_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS expo_ticket_id text NULL;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_push_status_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_push_status_check
  CHECK (push_status IN ('pending', 'processing', 'sent', 'skipped', 'failed'));

CREATE INDEX IF NOT EXISTS idx_notifications_pending_dispatch
  ON public.notifications (created_at DESC)
  WHERE push_status IN ('pending', 'processing');

-- 5. Keep client UPDATE guard strict across the new dispatch columns
CREATE OR REPLACE FUNCTION public.enforce_notification_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body IS DISTINCT FROM OLD.body
       OR NEW.data IS DISTINCT FROM OLD.data
       OR NEW.source_entity_id IS DISTINCT FROM OLD.source_entity_id
       OR NEW.push_status IS DISTINCT FROM OLD.push_status
       OR NEW.push_error IS DISTINCT FROM OLD.push_error
       OR NEW.dispatch_attempts IS DISTINCT FROM OLD.dispatch_attempts
       OR NEW.last_dispatch_attempt_at IS DISTINCT FROM OLD.last_dispatch_attempt_at
       OR NEW.expo_ticket_id IS DISTINCT FROM OLD.expo_ticket_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only notification read status can be updated by clients'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.is_read = true AND OLD.read_at IS NULL THEN
      NEW.read_at := pg_catalog.now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
```

### D.1 Rollback Plan
```sql
DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_push_status_check;
UPDATE public.notifications SET push_status = 'pending' WHERE push_status = 'processing';
ALTER TABLE public.notifications ADD CONSTRAINT notifications_push_status_check
  CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed'));
ALTER TABLE public.notifications
  DROP COLUMN IF EXISTS expo_ticket_id,
  DROP COLUMN IF EXISTS last_dispatch_attempt_at,
  DROP COLUMN IF EXISTS dispatch_attempts;
DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, text);
DROP INDEX IF EXISTS public.uq_push_tokens_active_token;
```

---

## E. Comprehensive Testing Plan (To Execute After Approval)

| # | Test Scenario | Expected Verified Result |
| --- | --- | --- |
| **1** | **Two accounts on one phone (A → B)** | User A registers `ExponentPushToken[DEV1]` → active for A. User B registers `ExponentPushToken[DEV1]` → A's row automatically becomes `is_active = false`, B's row is `is_active = true`, total active rows for `DEV1` = `1`. |
| **2** | **One account on two phones (A on DEV1 + DEV2)** | User A registers `DEV1` and `DEV2` → both rows remain `is_active = true` simultaneously (`count = 2`). |
| **3** | **Sign-out & re-login** | User A calls `deactivate_my_push_token(DEV1)` before `signOut()` → returns `true`, `is_active = false`. Re-login calls `register_my_push_token(DEV1)` → reactivates existing row without duplicating it. |
| **4** | **Duplicate token registration (same user)** | Repeated `register_my_push_token(DEV1)` by User A updates `last_used_at`/`updated_at` idempotently (`count = 1`). |
| **5** | **Invalid token / platform / unauthenticated caller** | Malformed token (`"fake-token"`), invalid platform (`"windows"`), or `anon` caller rejected with `22023` / `42501`. |
| **6** | **Concurrent registration race (A & B simultaneously)** | Two concurrent transactions calling `register_my_push_token` with the same token serialize via `pg_advisory_xact_lock`, producing 0 errors and exactly 1 active owner. |
| **7** | **Duplicate / replayed Webhook delivery** | Two concurrent webhook POSTs for the same `notification.id`: first claims `pending -> processing` and sends once; second sees 0 rows and returns `200 { skipped: "already_claimed" }`. |
| **8** | **Webhook missing or wrong secret** | Request without `x-push-webhook-secret` or with wrong secret returns `401 Unauthorized` immediately without querying DB or calling Expo Push API. |
| **9** | **Client tampering with `notifications` dispatch columns** | Authenticated client attempting `UPDATE notifications SET push_status = 'pending', dispatch_attempts = 0` is blocked by `trg_notifications_enforce_update` (`42501`). |
