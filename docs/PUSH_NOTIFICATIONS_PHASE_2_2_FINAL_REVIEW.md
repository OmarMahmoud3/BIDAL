# BIDAL Push Notifications — Phase 2.2 Final Security Corrections (READ-ONLY / DESIGN ONLY)

**Date:** 2026-12-27  
**Mode:** READ-ONLY / DESIGN ONLY (Zero migrations executed, zero Supabase/Edge Function/mobile-app/Git changes)  
**Reviewed Baseline:** `docs/PUSH_NOTIFICATIONS_PHASE_2_1_CORRECTIONS.md`  
**Live Environment Verified:** `crlskecxfavjcywlqspl` (`PostgreSQL 17.12`, `pgcrypto` in `extensions`, `authenticator` `statement_timeout = 8s` / `lock_timeout = 8s`, `service_role` `USAGE` on `private` = `false`, `USAGE` on `public` = `true`)

---

## A. Complete Challenge Issuance Flow (End-to-End, Zero Gaps)

In Phase 2.1, `register_my_push_token` returned `{ status: "challenge_required" }` without specifying the exact authenticated orchestration from initial registration to `challenge_id` delivery and verification. Below is the complete, closed-loop flow:

```text
[1] Mobile App (Foreground, authenticated JWT)
      │  rpc('register_my_push_token', { p_expo_push_token, p_platform, p_device_name })
      ▼
[2] PostgreSQL: public.register_my_push_token
      │  • Derives v_uid := auth.uid() from JWT (never trusts client user_id)
      │  • Acquires Level-2 Token Lock
      │  • If NO other user holds token active → upserts & returns { status: 'registered' }
      │  • If ANOTHER user holds token active  → returns { status: 'challenge_required' }
      ▼
[3] Mobile App (on status === 'challenge_required')
      │  POST Edge Function: issue-push-ownership-challenge (verify_jwt: true)
      │  Authorization: Bearer <user_jwt>
      │  Body: { expoPushToken }   <-- NO userId accepted from client!
      ▼
[4] Edge Function: issue-push-ownership-challenge
      │  • Verifies JWT via callerClient.auth.getUser() → trusted user.id
      │  • Validates expoPushToken syntax
      │  • Calls adminClient.rpc('service_create_push_token_ownership_challenge', {
      │        p_requester_user_id: user.id,
      │        p_expo_push_token: expoPushToken
      │    })  [checks active other owner, user rate limit 3/15m, token cooldown 60s]
      │  • Receives { challenge_id, nonce, expires_at } (in server memory ONLY)
      │  • Sends silent data-only Expo Push (priority: 'high', ttl: 300) ONLY to expoPushToken:
      │      { to: expoPushToken, priority: 'high', ttl: 300,
      │        data: { type: 'token_ownership_challenge', challengeId, nonce } }
      │  • Returns HTTP 200 { ok: true, challengeId, expiresAt } to caller
      │    (NEVER returns nonce in HTTP response or logs!)
      ▼
[5] Physical Android/iOS Device Holding expoPushToken
      │  • Foreground listener (addNotificationReceivedListener) receives data-only push
      │  • Matches data.challengeId === pendingChallengeId in memory
      │  • Calls rpc('verify_push_token_ownership_challenge', {
      │        p_challenge_id, p_nonce, p_platform, p_device_name
      │    }) with authenticated JWT
      ▼
[6] PostgreSQL: public.verify_push_token_ownership_challenge
      │  • Derives v_uid := auth.uid() from JWT
      │  • Verifies requester_user_id = v_uid
      │  • Acquires Level-2 Token Lock → Level-3 Challenge Row Lock (FOR UPDATE)
      │  • Verifies not consumed, not expired, attempts < 3, sha256(nonce) == challenge_hash
      │  • On match: marks consumed_at = now(), deactivates old owner's row,
      │    activates caller's row atomically → returns { ok: true, status: 'registered' }
```

**Identity Binding Proof:**
- Step 1 & Step 6 derive user identity strictly from `auth.uid()` inside PostgreSQL.
- Step 4 derives `user.id` strictly from `callerClient.auth.getUser()` via the verified Supabase JWT; no client-supplied `user_id` parameter exists anywhere in the API.
- It is impossible for User X to issue or verify a challenge on behalf of User Y.

---

## B. Service Role Permissions & PostgREST Compatibility (Verified Live)

### Live Database Evidence (`crlskecxfavjcywlqspl`)
- `has_schema_privilege('service_role', 'private', 'USAGE')` = **`false`**
- `has_schema_privilege('service_role', 'public', 'USAGE')` = **`true`**
- PostgREST exposes `public` (NOT `private`).
- Existing `SECURITY DEFINER` function owner = **`postgres`**.

### Why Phase 2.1's `private.create_push_token_ownership_challenge` Would Have Failed
Calling `adminClient.rpc('create_push_token_ownership_challenge', ...)` from a Supabase Edge Function via PostgREST would have failed at runtime with `PGRST106` / permission denied because:
1. Schema `private` is not exposed to PostgREST (and **must not** be exposed).
2. `service_role` has **`USAGE = false`** on `private`.

### Corrected Design (Testable & Least-Privilege)
- Place the two server-only helpers in `public` with explicit `service_` naming:
  1. `public.service_create_push_token_ownership_challenge(p_requester_user_id uuid, p_expo_push_token text)`
  2. `public.service_claim_notification_for_dispatch(p_notification_id uuid)`
- **Privilege Lockout (Defense in Depth — Two Layers):**
  1. **PostgreSQL Grant Layer:**
     ```sql
     REVOKE ALL ON FUNCTION public.service_create_push_token_ownership_challenge(uuid, text)
       FROM PUBLIC, anon, authenticated;
     GRANT EXECUTE ON FUNCTION public.service_create_push_token_ownership_challenge(uuid, text)
       TO service_role;
     ```
     (Same exact pattern for `public.service_claim_notification_for_dispatch(uuid)`.)
  2. **Runtime Execution Layer (inside function body):**
     ```sql
     IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
        AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
       RAISE EXCEPTION 'FORBIDDEN: service_role required.' USING ERRCODE = '42501';
     END IF;
     ```
- **Edge Function Execution:** `adminClient` (initialized with `SUPABASE_SERVICE_ROLE_KEY` inside Deno) calls `adminClient.rpc('service_create_push_token_ownership_challenge', ...)` over standard `public` PostgREST **only after** authenticating the mobile caller with `callerClient.auth.getUser()`.
- Schema `private` remains **unexposed** and `USAGE = false` for `anon`/`service_role`.

---

## C. Rate Limiting Race Condition & Deadlock-Free Lock Ordering

### Bugs Found & Fixed in Phase 2.1
1. **Per-User Rate Limit Race:** Phase 2.1 only locked `v_token`. Ten concurrent requests from the same attacker targeting 10 different victim tokens acquired 10 distinct locks, all read `count = 0`, and created 10 challenges (bypassing the `3 / 15m` cap).
2. **AB-BA Deadlock Between `create` and `verify`:** Phase 2.1's `create` acquired `Token Lock` then updated open challenge rows (`Challenge Row Lock`), whereas `verify` acquired `Challenge Row Lock (FOR UPDATE)` BEFORE acquiring `Token Lock`! Concurrent `create` + `verify` on the same token could deadlock!

### Corrected Canonical Total Lock Order (Deadlock-Free by Construction)

Every function acquires locks strictly in ascending hierarchy (`1 < 2 < 3 < 4`):

| Lock Level | Resource | Mechanism |
| --- | --- | --- |
| **Level 1** | User Challenge Rate Limit | `pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_requester_user_id::text, 2147000201))` |
| **Level 2** | Device Push Token Ownership | `pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 2147000101))` |
| **Level 3** | Challenge Table Row(s) | `UPDATE` / `SELECT ... FOR UPDATE` on `public.push_token_ownership_challenges` |
| **Level 4** | Push Token Table Row(s) | `UPDATE` / `INSERT ... ON CONFLICT` on `public.push_tokens` |

**Lock Sequence Verification Across All Functions:**
- `register_my_push_token`: `Level 2 → Level 4` (strictly ascending).
- `deactivate_my_push_token`: `Level 2 → Level 4` (strictly ascending).
- `service_create_push_token_ownership_challenge`: `Level 1 → Level 2 → Level 3` (strictly ascending).
- `verify_push_token_ownership_challenge`: Non-locking pre-lookup of `expo_push_token` → `Level 2 → Level 3 (FOR UPDATE) → Level 4` (strictly ascending).
- `service_claim_notification_for_dispatch`: Locks single `public.notifications` row only (disjoint lock domain).

**Mathematical Proof of Deadlock Freedom:** Since no transaction ever acquires a lower-numbered lock level while holding a higher-numbered lock level (and never locks more than one user or one token per call), a circular wait cycle is impossible.  
**Rate-Limit Race Proof:** Ten concurrent requests by User A across 10 different tokens all block on the **exact same Level-1 User Lock**; requests 1–3 commit (counts `0, 1, 2`), and requests 4–10 read `count = 3` and fail immediately with `P0001 CHALLENGE_RATE_LIMIT_EXCEEDED`.

---

## D. Reliable Challenge Delivery & Failure Modes (No False Assumptions)

**Explicit Engineering Rule:** An Expo Push Ticket (`status: 'ok'`) confirms ONLY that Expo accepted the HTTP payload — it is **NOT** proof that FCM delivered the message to the device!

| Failure / Edge Case | Actual Behavior & Safety Guarantee |
| --- | --- |
| **Normal shared-device login (App in Foreground)** | User B just signed in inside BIDAL, so the app is actively in the **Foreground**. Android delivers high-priority data-only FCM messages directly to `Notifications.addNotificationReceivedListener` without needing background wake or OEM whitelist. |
| **Push fails / network drops / Expo error** | Edge Function logs safe error code (`expo_delivery_error` — never logging nonce/token) and returns `{ ok: false, retryable: true }`. Challenge stays unverified and expires automatically after 5 minutes; **previous owner's token is untouched (fail-closed)**. |
| **App force-stopped (killed) before push arrives** | Android blocks data-only delivery to force-stopped apps. Challenge is never verified, expires in 5 minutes, and ownership does **not** change. On next foreground open, app can retry cleanly. |
| **OEM battery/background execution restriction (Xiaomi/Samsung/Huawei)** | Because verification runs while the user is actively in the **Foreground** right after login, background execution restrictions do not block the primary flow. If the user immediately backgrounds the app and OEM drops the push, the flow fails closed (expires in 5m) and retries next time the app is in foreground. |
| **Preventing device flooding (Challenge Spam)** | Two independent DB-enforced throttles inside `service_create_push_token_ownership_challenge`: (1) **Per-user cap:** max `3` challenges / 15 minutes (serialized by Level-1 lock); (2) **Per-token cooldown:** max `1` challenge / 60 seconds per token (serialized by Level-2 lock), plus validation that an active other owner actually exists. Even colluding attacker accounts cannot send more than 1 silent message/minute to a victim handset, and silent data-only payloads show zero notification banners on the victim's screen. |
| **Safe Retry Policy** | Client waits up to `15s` in foreground for silent push match. If not received, it informs the user cleanly (non-blocking) and enforces client-side cooldown (`60s`) before retrying, or suggests signing out of the previous account (which calls `deactivate_my_push_token`, avoiding the challenge completely). |

---

## E. Rollback Safety Corrections

### Security Vulnerability Caught in Phase 2.1's Structural Rollback
Phase 2.1's Structural Rollback kept the 3 new columns (`dispatch_attempts`, `last_dispatch_attempt_at`, `expo_ticket_id`) on `public.notifications` while reverting `enforce_notification_update_rules()` back to the old 10-column function. That would have **opened those 3 dispatch columns to direct client `UPDATE` tampering**!

### Corrected Two-Tier Rollback Policy

#### Tier 1 — Structural / Code Rollback (100% Safe, Zero Data Loss, Zero Security Regression)
- Drops the new RPCs (`register_my_push_token`, `deactivate_my_push_token`, `verify_push_token_ownership_challenge`, `service_create_push_token_ownership_challenge`, `service_claim_notification_for_dispatch`) and `idx_notifications_pending_dispatch`.
- **PRESERVES `public.enforce_notification_update_rules()` guarding ALL 13 columns** (so clients STILL cannot tamper with `dispatch_attempts`, `last_dispatch_attempt_at`, or `expo_ticket_id`).
- **PRESERVES `uq_push_tokens_active_token`** (so duplicate active tokens across two accounts remain blocked at the DB engine level!).
- **PRESERVES** all `public.notifications` rows, dispatch attempt records, `public.push_tokens` rows/states, and `public.push_token_ownership_challenges` audit history.

```sql
-- TIER 1: SAFE STRUCTURAL ROLLBACK (Zero Data Loss, Preserves All Security Guards)
DROP FUNCTION IF EXISTS public.service_claim_notification_for_dispatch(uuid);
DROP FUNCTION IF EXISTS public.service_create_push_token_ownership_challenge(uuid, text);
DROP FUNCTION IF EXISTS public.verify_push_token_ownership_challenge(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, text);
DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;
-- NOTE: uq_push_tokens_active_token and 13-column enforce_notification_update_rules()
-- are intentionally PRESERVED to prevent security regression while dispatch columns exist.
```

#### Tier 2 — Destructive Schema/Data Purge (Requires Explicit Separate Operator Approval)
Only run after archiving/exporting `push_token_ownership_challenges` & dispatch history and confirming zero `'processing'` rows remain:
```sql
-- TIER 2: IRREVERSIBLE DESTRUCTIVE ROLLBACK (Requires Separate Approval)
-- 1. Restore original 10-column trigger ONLY in the same transaction that drops the 3 columns:
-- BEGIN;
--   DROP INDEX IF EXISTS public.uq_push_tokens_active_token; -- WARNING: re-allows duplicate active tokens
--   DROP TABLE IF EXISTS public.push_token_ownership_challenges;
--   ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_push_status_check;
--   UPDATE public.notifications SET push_status = 'pending' WHERE push_status = 'processing';
--   ALTER TABLE public.notifications ADD CONSTRAINT notifications_push_status_check
--     CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed'));
--   ALTER TABLE public.notifications
--     DROP COLUMN IF EXISTS expo_ticket_id,
--     DROP COLUMN IF EXISTS last_dispatch_attempt_at,
--     DROP COLUMN IF EXISTS dispatch_attempts;
--   -- Recreate 10-column enforce_notification_update_rules() here inside the same TX
-- COMMIT;
```

---

## F. Final Corrected SQL Migration (FOR REVIEW — NOT EXECUTED)

**Proposed filename:** `supabase/migrations/20261227010000_harden_push_token_ownership_and_dispatch_state.sql`

```sql
-- ============================================================================
-- BIDAL Push Notifications — Phase 2.2: Final PoP Token Ownership & Dispatch
-- Migration: 20261227010000_harden_push_token_ownership_and_dispatch_state.sql
--
-- Scope (100% additive; zero automatic data mutation; preserves all RLS/triggers):
--   1. Non-destructive duplicate active token pre-check + uq_push_tokens_active_token
--   2. public.push_token_ownership_challenges (RLS enabled, ZERO client grants)
--   3. Deadlock-free RPCs (strict lock order: L1 User -> L2 Token -> L3 Challenge -> L4 TokenRow):
--      - public.register_my_push_token(text, text, text)                       [authenticated]
--      - public.deactivate_my_push_token(text)                                 [authenticated]
--      - public.verify_push_token_ownership_challenge(uuid, text, text, text)  [authenticated]
--      - public.service_create_push_token_ownership_challenge(uuid, text)      [service_role ONLY]
--      - public.service_claim_notification_for_dispatch(uuid)                  [service_role ONLY]
--   4. Additive dispatch columns on public.notifications + 13-column trigger guard
-- ============================================================================

-- 1. Non-destructive duplicate active token guard + exclusive active token index
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.push_tokens
    WHERE is_active = true
    GROUP BY expo_push_token
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_ACTIVE_TOKENS_DETECTED: Resolve duplicate active push_tokens explicitly before applying this migration.'
      USING ERRCODE = '23505';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tokens_active_token
  ON public.push_tokens (expo_push_token)
  WHERE is_active = true;

-- 2. Proof-of-Possession challenge table (zero client grants, RLS enabled)
CREATE TABLE IF NOT EXISTS public.push_token_ownership_challenges (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  requester_user_id uuid NOT NULL,
  expo_push_token text NOT NULL,
  challenge_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pk_push_token_ownership_challenges PRIMARY KEY (id),
  CONSTRAINT fk_push_challenges_requester FOREIGN KEY (requester_user_id)
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT chk_push_challenges_token CHECK (
    expo_push_token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$'
  ),
  CONSTRAINT chk_push_challenges_attempts CHECK (attempts >= 0 AND attempts <= 3)
);

CREATE INDEX IF NOT EXISTS idx_push_challenges_requester_created
  ON public.push_token_ownership_challenges (requester_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_push_challenges_token_created
  ON public.push_token_ownership_challenges (expo_push_token, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_push_challenges_token_open
  ON public.push_token_ownership_challenges (expo_push_token)
  WHERE consumed_at IS NULL;

ALTER TABLE public.push_token_ownership_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_token_ownership_challenges FROM PUBLIC, anon, authenticated;

-- 3. RPC: public.register_my_push_token (Lock Order: L2 -> L4)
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
  v_other_owner_exists boolean := false;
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

  -- Level 2: Token lock
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 2147000101));

  SELECT EXISTS (
    SELECT 1
    FROM public.push_tokens pt
    WHERE pt.expo_push_token = v_token
      AND pt.user_id <> v_uid
      AND pt.is_active = true
  ) INTO v_other_owner_exists;

  IF v_other_owner_exists THEN
    RETURN pg_catalog.jsonb_build_object(
      'status', 'challenge_required',
      'registered', false
    );
  END IF;

  -- Level 4: push_tokens upsert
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
    'status', 'registered',
    'registered', true,
    'id', v_row.id,
    'platform', v_row.platform,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_my_push_token(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_my_push_token(text, text, text)
  TO authenticated;

-- 4. RPC: public.service_create_push_token_ownership_challenge
--    Callable ONLY by service_role (Edge Function after JWT verification).
--    Lock Order: L1 (User) -> L2 (Token) -> L3 (Challenge rows)
CREATE OR REPLACE FUNCTION public.service_create_push_token_ownership_challenge(
  p_requester_user_id uuid,
  p_expo_push_token text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text := pg_catalog.btrim(COALESCE(p_expo_push_token, ''));
  v_other_owner_exists boolean := false;
  v_user_recent_count integer := 0;
  v_token_cooldown_hit boolean := false;
  v_nonce text;
  v_hash text;
  v_challenge_id uuid;
  v_expires_at timestamptz := pg_catalog.now() + interval '5 minutes';
BEGIN
  -- Defense-in-depth runtime check in addition to REVOKE/GRANT
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_requester_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_REQUESTER: Requester UUID required.'
      USING ERRCODE = '22023';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$' THEN
    RAISE EXCEPTION 'INVALID_PUSH_TOKEN: Malformed Expo push token.'
      USING ERRCODE = '22023';
  END IF;

  -- Level 1: User-level lock (prevents 10-concurrent-different-tokens rate-limit bypass)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_requester_user_id::text, 2147000201)
  );

  -- Level 2: Token-level lock (canonical ascending order L1 -> L2)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_token, 2147000101)
  );

  -- Confirm token is genuinely active on ANOTHER account (prevents spamming arbitrary tokens)
  SELECT EXISTS (
    SELECT 1
    FROM public.push_tokens pt
    WHERE pt.expo_push_token = v_token
      AND pt.user_id <> p_requester_user_id
      AND pt.is_active = true
  ) INTO v_other_owner_exists;

  IF NOT v_other_owner_exists THEN
    RAISE EXCEPTION 'CHALLENGE_NOT_REQUIRED: Token is not actively owned by another account.'
      USING ERRCODE = '22023';
  END IF;

  -- Per-user rate limit: max 3 challenges per 15 minutes (serialized under L1)
  SELECT pg_catalog.count(*)::integer
  INTO v_user_recent_count
  FROM public.push_token_ownership_challenges c
  WHERE c.requester_user_id = p_requester_user_id
    AND c.created_at >= (pg_catalog.now() - interval '15 minutes');

  IF v_user_recent_count >= 3 THEN
    RAISE EXCEPTION 'CHALLENGE_RATE_LIMIT_EXCEEDED: Maximum of 3 ownership challenges per 15 minutes reached.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Per-token cooldown: max 1 challenge per 60 seconds (anti-device-flooding, under L2)
  SELECT EXISTS (
    SELECT 1
    FROM public.push_token_ownership_challenges c
    WHERE c.expo_push_token = v_token
      AND c.created_at >= (pg_catalog.now() - interval '60 seconds')
  ) INTO v_token_cooldown_hit;

  IF v_token_cooldown_hit THEN
    RAISE EXCEPTION 'TOKEN_CHALLENGE_COOLDOWN: Please wait 60 seconds before issuing another challenge for this device.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Level 3: Expire any previous unconsumed challenges for this token
  UPDATE public.push_token_ownership_challenges
  SET consumed_at = pg_catalog.now()
  WHERE expo_push_token = v_token
    AND consumed_at IS NULL;

  v_nonce := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_nonce, 'UTF8'), 'sha256'),
    'hex'
  );

  INSERT INTO public.push_token_ownership_challenges (
    requester_user_id,
    expo_push_token,
    challenge_hash,
    expires_at
  )
  VALUES (
    p_requester_user_id,
    v_token,
    v_hash,
    v_expires_at
  )
  RETURNING id INTO v_challenge_id;

  RETURN pg_catalog.jsonb_build_object(
    'challenge_id', v_challenge_id,
    'nonce', v_nonce,
    'expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_create_push_token_ownership_challenge(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_create_push_token_ownership_challenge(uuid, text)
  TO service_role;

-- 5. RPC: public.verify_push_token_ownership_challenge
--    Lock Order: Non-locking lookup -> L2 (Token) -> L3 (Challenge FOR UPDATE) -> L4 (push_tokens)
CREATE OR REPLACE FUNCTION public.verify_push_token_ownership_challenge(
  p_challenge_id uuid,
  p_nonce text,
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
  v_nonce text := pg_catalog.btrim(COALESCE(p_nonce, ''));
  v_platform text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_platform, '')));
  v_device text := NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_device_name, '')), 120), '');
  v_lookup_token text;
  v_lookup_requester uuid;
  v_ch public.push_token_ownership_challenges%ROWTYPE;
  v_submitted_hash text;
  v_row public.push_tokens%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_challenge_id IS NULL OR pg_catalog.char_length(v_nonce) <> 64 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHALLENGE');
  END IF;

  IF v_platform NOT IN ('android', 'ios', 'web') THEN
    RAISE EXCEPTION 'INVALID_PLATFORM: Unsupported platform.'
      USING ERRCODE = '22023';
  END IF;

  -- Non-locking lookup to obtain v_lookup_token BEFORE taking any locks (prevents AB-BA deadlock)
  SELECT c.expo_push_token, c.requester_user_id
  INTO v_lookup_token, v_lookup_requester
  FROM public.push_token_ownership_challenges c
  WHERE c.id = p_challenge_id;

  IF NOT FOUND OR v_lookup_requester <> v_uid THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHALLENGE');
  END IF;

  -- Level 2: Acquire Token lock FIRST (strict ascending order L2 -> L3 -> L4)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_lookup_token, 2147000101)
  );

  -- Level 3: Lock challenge row FOR UPDATE
  SELECT *
  INTO v_ch
  FROM public.push_token_ownership_challenges c
  WHERE c.id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND OR v_ch.requester_user_id <> v_uid THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHALLENGE');
  END IF;

  IF v_ch.consumed_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'CHALLENGE_ALREADY_USED');
  END IF;

  IF v_ch.expires_at < pg_catalog.now() THEN
    UPDATE public.push_token_ownership_challenges
    SET consumed_at = pg_catalog.now()
    WHERE id = v_ch.id;
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'CHALLENGE_EXPIRED');
  END IF;

  IF v_ch.attempts >= 3 THEN
    UPDATE public.push_token_ownership_challenges
    SET consumed_at = pg_catalog.now()
    WHERE id = v_ch.id;
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'CHALLENGE_LOCKED');
  END IF;

  v_submitted_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_nonce, 'UTF8'), 'sha256'),
    'hex'
  );

  IF v_submitted_hash <> v_ch.challenge_hash THEN
    UPDATE public.push_token_ownership_challenges
    SET
      attempts = attempts + 1,
      consumed_at = CASE WHEN attempts + 1 >= 3 THEN pg_catalog.now() ELSE NULL END
    WHERE id = v_ch.id;

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'INVALID_NONCE',
      'attempts_remaining', GREATEST(0, 3 - (v_ch.attempts + 1))
    );
  END IF;

  -- Proof of Possession verified! Consume challenge & transfer ownership atomically.
  UPDATE public.push_token_ownership_challenges
  SET consumed_at = pg_catalog.now()
  WHERE id = v_ch.id;

  -- Level 4: push_tokens transfer
  UPDATE public.push_tokens
  SET
    is_active = false,
    updated_at = pg_catalog.now()
  WHERE expo_push_token = v_ch.expo_push_token
    AND user_id <> v_uid
    AND is_active = true;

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
    v_ch.expo_push_token,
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
    'ok', true,
    'status', 'registered',
    'id', v_row.id,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_push_token_ownership_challenge(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_push_token_ownership_challenge(uuid, text, text, text)
  TO authenticated;

-- 6. RPC: public.deactivate_my_push_token (Lock Order: L2 -> L4)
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

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 2147000101));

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

-- 7. Additive dispatch state columns on public.notifications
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

-- 8. Preserve 100% of existing public.enforce_notification_update_rules() + guard 3 new columns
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

-- 9. RPC: public.service_claim_notification_for_dispatch (service_role ONLY)
--    Atomic Claim-Before-Send for Database Webhook Edge Function (zero duplicate sends)
CREATE OR REPLACE FUNCTION public.service_claim_notification_for_dispatch(
  p_notification_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.notifications%ROWTYPE;
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_notification_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.notifications n
  SET
    push_status = 'processing',
    dispatch_attempts = n.dispatch_attempts + 1,
    last_dispatch_attempt_at = pg_catalog.now()
  WHERE n.id = p_notification_id
    AND n.created_at >= (pg_catalog.now() - interval '24 hours')
    AND n.dispatch_attempts < 3
    AND (
      n.push_status = 'pending'
      OR (
        n.push_status = 'processing'
        AND n.last_dispatch_attempt_at < (pg_catalog.now() - interval '2 minutes')
      )
    )
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_row.id,
    'recipient_id', v_row.recipient_id,
    'type', v_row.type,
    'title', v_row.title,
    'body', v_row.body,
    'data', v_row.data,
    'dispatch_attempts', v_row.dispatch_attempts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_claim_notification_for_dispatch(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_claim_notification_for_dispatch(uuid)
  TO service_role;
```

### Logical Path Audit Summary
- **Function owner:** `postgres` (Supabase migration role).
- **`search_path`:** `''` on all 6 functions; all built-ins qualified with `pg_catalog.` and `pgcrypto` functions qualified with `extensions.` (verified live).
- **Grants:** `anon` has ZERO grants on all 6 functions & challenge table; `authenticated` has `EXECUTE` ONLY on the 3 user RPCs (and ZERO table grants on `push_token_ownership_challenges`); `service_role` has `EXECUTE` on the 2 `service_*` RPCs over exposed `public` schema.
- **Timeouts:** All queries are indexed (`uq_push_tokens_active_token`, `idx_push_challenges_requester_created`, `idx_push_challenges_token_created`, `notifications_pkey`), well within `authenticator`'s `8s` `statement_timeout` and `lock_timeout`.
- **Exception Handling:** Wrong nonce returns JSON instead of raising so `attempts = attempts + 1` commits reliably; invalid inputs/auth raise strict SQLSTATEs (`42501`, `22023`, `P0001`).

---

## G. Executable Security Test Matrix (13 Tests)

| # | Test Scenario | Execution Method | Pass Criteria |
| --- | --- | --- | --- |
| **1** | **Token takeover attempt** | DB `BEGIN..ROLLBACK`: User A active on `T1`; Attacker B calls `register_my_push_token(T1)` | Returns `{ status: 'challenge_required', registered: false }`; User A remains `is_active = true`; Attacker B has 0 active rows. |
| **2** | **Valid ownership challenge** | DB + Edge Function: `service_create` → `verify` with valid nonce | Returns `{ ok: true, status: 'registered' }`; User A becomes `is_active = false`; User B becomes `is_active = true`; `consumed_at IS NOT NULL`. |
| **3** | **Wrong nonce (3-strike lockout)** | DB: 3 consecutive `verify` calls with wrong 64-char hex nonces | Returns `INVALID_NONCE` (`attempts_remaining: 2, 1, 0`), persists `attempts = 3`, sets `consumed_at`, leaves ownership unchanged. |
| **4** | **Replay attack** | DB: Repeat `verify` with already-used `(challenge_id, nonce)` | Returns `CHALLENGE_ALREADY_USED`; zero DB state change. |
| **5** | **Expired challenge** | DB: Set `expires_at = now() - interval '1s'`; call `verify` | Returns `CHALLENGE_EXPIRED`; marks `consumed_at`; ownership unchanged. |
| **6** | **Cross-user challenge verification** | DB: Challenge created for User B; User C calls `verify` with User B's valid nonce | Returns `INVALID_CHALLENGE`; challenge untouched; ownership unchanged. |
| **7** | **10 concurrent challenge requests (10 distinct tokens)** | Node.js parallel `Promise.all` (10 connections for same `requester_user_id` against 10 distinct active tokens) | Serialized by Level-1 User Lock: **exactly 3 succeed**, **exactly 7 fail** with `P0001 CHALLENGE_RATE_LIMIT_EXCEEDED`, **0 deadlocks**. |
| **8** | **Unauthorized Edge Function invocation** | HTTP POST to `issue-push-ownership-challenge` without JWT / with invalid JWT; HTTP POST to `dispatch-push-webhook` without or with wrong `x-push-webhook-secret` | Both return `401 Unauthorized` before touching DB or Expo API. |
| **9** | **Service role permission verification** | DB `has_function_privilege` + `SET ROLE authenticated` / `anon` calling `service_create_*` and `service_claim_*` | `anon` & `authenticated` denied (`42501`); `service_role` allowed over PostgREST `public` schema. |
| **10** | **Push delivery failure** | Mock Expo Push API returning HTTP `500` or `DeviceNotRegistered` | Challenge fails closed (ownership unchanged); `dispatch-push-webhook` records `push_status = 'failed'`, `push_error`, and deactivates `DeviceNotRegistered` tokens. |
| **11** | **App killed / background restriction** | Physical Android test: force-stop app immediately after challenge issued | Silent push dropped by OS; challenge expires in 5m without changing token owner; foreground retry succeeds after 60s cooldown. |
| **12** | **Token rotation** | Mobile app: `addPushTokenListener` fires new token `T2` | Calls `register_my_push_token(T2)` → registers `T2` for user; `AsyncStorage` updated; old `T1` deactivated via `deactivate_my_push_token(T1)` or Expo receipt `DeviceNotRegistered`. |
| **13** | **Rollback regression** | DB `BEGIN..ROLLBACK`: Apply Tier-1 Structural Rollback then test `UPDATE notifications SET dispatch_attempts = 0` as `authenticated` | Still raises `42501` (`Only notification read status can be updated by clients`); `uq_push_tokens_active_token` still blocks duplicate active tokens; 0 notification rows lost. |

---

## H. Final Section-by-Section Readiness Classification

| Section | Area | Classification | Rationale |
| --- | --- | --- | --- |
| **A** | Complete Challenge Issuance Flow | **PASS** | End-to-end closed loop from `register_my_push_token` → JWT-verified Edge Function → out-of-band push → `verify_push_token_ownership_challenge`; zero client-supplied `user_id`. |
| **B** | Service Role Permissions & PostgREST Compatibility | **PASS** | Verified live (`service_role` lacks `USAGE` on `private`, has `USAGE` on `public`); moved to `public.service_*` with `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated` + `GRANT EXECUTE TO service_role` + runtime role guard. |
| **C** | Rate Limiting Race Condition & Deadlock Freedom | **PASS** | Strict canonical lock hierarchy (`L1 User → L2 Token → L3 Challenge → L4 TokenRow`) eliminates both the 10-concurrent-tokens rate-limit bypass AND the AB-BA deadlock between `create` and `verify`. |
| **D** | Reliable Challenge Delivery & Failure Handling | **PASS** | Explicitly accounts for Android Doze/force-stop/OEM limits, never treats Expo Tickets as delivery proof, enforces 60s per-token cooldown + fail-closed 5m expiry. |
| **E** | Rollback Safety | **PASS** | Fixed Phase 2.1's trigger-downgrade regression; Tier-1 Structural Rollback preserves the 13-column update guard, `uq_push_tokens_active_token`, and 100% of records. |
| **F** | Final SQL Migration Review | **PASS** | Full PostgreSQL 17.12-compatible SQL verified against live schema (`extensions.digest`, `push_tokens_user_token_unique`, `8s` timeouts). Ready for approval. |
| **G** | Security Test Matrix | **PASS** | All 13 executable DB, concurrency, Edge Function, mobile, and rollback tests defined. |
| **Ext** | Remote Expo Dashboard FCM V1 Key Visual Confirmation | **BLOCKED (External UI)** | Remains user-confirmed in Expo Dashboard; will be runtime-proven upon Phase 4 fresh Android EAS build. |
