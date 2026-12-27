# BIDAL Push Notifications — Phase 2.1 Security Corrections (READ-ONLY / DESIGN ONLY)

**Date:** 2026-12-27  
**Mode:** READ-ONLY DESIGN REVIEW (Zero migrations executed, zero tables/policies/triggers/Edge Functions/app files modified)  
**Base Document Reviewed:** `docs/PUSH_NOTIFICATIONS_PHASE_2_DESIGN_REVIEW.md`  
**Live DB Verified:** `crlskecxfavjcywlqspl` (`PostgreSQL 17.12`, `pgcrypto` in schema `extensions`)

---

## 1. Push Token Ownership Proof (Proof of Possession — PoP)

### 1.1 Vulnerability in Phase 2.0 Design
In Phase 2.0, `register_my_push_token(p_expo_push_token)` automatically deactivated any other user's active row holding `p_expo_push_token` simply because the caller presented a syntactically valid token string.  
**Attack:** If Attacker A obtains or guesses Victim B's `ExponentPushToken[...]`, Attacker A calls `register_my_push_token(victim_token)` and hijacks Victim B's push token (DoS against Victim B + misrouted notifications to Victim B's phone).

### 1.2 Threat Model
| Threat | Attacker Capability | Mitigation in Phase 2.1 |
| --- | --- | --- |
| **Remote Token Takeover** | Attacker knows Victim's `ExponentPushToken[...]` string (e.g., via leaked log), but does **not** hold Victim's physical device. | `register_my_push_token` **refuses** direct transfer when an active row belongs to another user. Instead, it creates a 5-minute one-time challenge and delivers the plaintext nonce **out-of-band via Expo Push API / FCM V1 exclusively to that physical device**. Only the physical device holding the FCM registration receives the nonce. |
| **Client-Spoofed `device_id`** | Attacker sends forged `device_id` header/param. | `device_id` is **never** trusted as proof of ownership; only the cryptographic out-of-band push nonce proves physical device possession. |
| **Challenge Replay / Reuse** | Attacker replays a previously valid `(challenge_id, nonce)`. | Row is locked `FOR UPDATE`, `consumed_at` is set atomically on first successful verification, and any subsequent attempt fails with `42501 CHALLENGE_ALREADY_USED`. |
| **Cross-User Challenge Hijack** | Attacker B tries to verify a challenge initiated by User A. | Challenge row binds `requester_user_id = auth.uid()`; mismatch raises `42501 FORBIDDEN`. |
| **Brute-Force / Challenge Spam** | Attacker guesses nonce or spams challenges to Victim's phone. | (1) Nonce is 32 bytes (`256 bits`) from `extensions.gen_random_bytes(32)` stored only as SHA-256 hash (`challenge_hash`); (2) max **3 verification attempts** per challenge; (3) max **3 challenges per user per 15 minutes** and **1 active challenge per token** at a time. |
| **Plaintext Nonce Exposure in DB/Logs** | Reader inspects `push_token_ownership_challenges`. | Only `challenge_hash` (SHA-256) is stored in PostgreSQL; RLS is enabled with **zero** `SELECT`/`INSERT`/`UPDATE`/`DELETE` grants for `anon`/`authenticated`. |

### 1.3 Corrected Ownership Flow
1. **Unclaimed or Already-Owned Token (Normal Case — 99% of logins):**
   - Caller invokes `public.register_my_push_token(p_token, p_platform, p_device_name)`.
   - Inside per-token advisory lock, PostgreSQL checks if any **other** user holds `is_active = true` for `p_token`.
   - If **NO other active owner** exists → registers/activates immediately and returns `{ status: "registered", ... }`.
2. **Active Token Held by Another User (Shared Device / Potential Takeover):**
   - `register_my_push_token` does **NOT** transfer ownership!
   - Checks rate limit (max 3 challenges / 15m per caller) and invalidates any expired unconsumed challenge for that token.
   - Generates a 256-bit nonce (`encode(extensions.gen_random_bytes(32), 'hex')`) inside an internal server-only flow (Edge Function `issue-push-ownership-challenge` or server-only RPC) that stores **only** `sha256(nonce)` in `public.push_token_ownership_challenges` (`expires_at = now() + interval '5 minutes'`) and pushes `{ type: "token_ownership_challenge", challengeId, nonce }` via Expo Push API (`data`-only / silent priority) to `p_token`.
   - Returns `{ status: "challenge_required", challenge_id, expires_at }` to the mobile client (**never** returning `nonce` in the HTTP/RPC response!).
   - On the **physical device**, the app receives the push payload containing `(challengeId, nonce)` and calls `public.verify_push_token_ownership_challenge(p_challenge_id, p_nonce, p_platform, p_device_name)`:
     - Verifies `auth.uid() = requester_user_id`, `consumed_at IS NULL`, `expires_at > now()`, `attempts < 3`, and `challenge_hash = sha256(p_nonce)`.
     - Atomically sets `consumed_at = now()`, deactivates previous owner's row, and activates `expo_push_token` for `auth.uid()`.
     - On wrong nonce: increments `attempts` (and burns challenge if `attempts >= 3`) — **important:** increments `attempts` in a non-rolled-back path or returns `{ ok: false, error: 'INVALID_NONCE' }` instead of `RAISE EXCEPTION` so the incremented `attempts` counter is actually persisted!

---

## 2. `ON CONFLICT` Compatibility Verification (Live DB Evidence)

Verified directly from `pg_constraint` and `pg_indexes` on `crlskecxfavjcywlqspl`:
- **Is `push_tokens_user_token_unique` in `pg_constraint`?** **YES.**
  - `conname`: `push_tokens_user_token_unique`
  - `contype`: `'u'` (`UNIQUE`)
  - `pg_get_constraintdef`: `UNIQUE (user_id, expo_push_token)`
- **Backing index in `pg_indexes`:**
  - `CREATE UNIQUE INDEX push_tokens_user_token_unique ON public.push_tokens USING btree (user_id, expo_push_token)`
- **Conclusion:** Both `ON CONFLICT ON CONSTRAINT push_tokens_user_token_unique` and `ON CONFLICT (user_id, expo_push_token)` are 100% valid on PostgreSQL 17.12 without altering the existing constraint.

---

## 3. Duplicate Active Token Read-Only Audit & Removal of Automatic Cleanup

### 3.1 Live Read-Only Query Results (Zero Full Tokens Printed, Zero Rows Modified)
| Metric | Live Value |
| --- | --- |
| `total_rows` in `public.push_tokens` | `0` |
| `active_rows` (`is_active = true`) | `0` |
| `duplicated_active_token_groups` | `0` |
| `affected_accounts` | `0` |
| `min_created_at` / `max_updated_at` | `null` / `null` |

### 3.2 Corrected Migration Strategy
- **Automatic cleanup `UPDATE` is REMOVED** from the migration.
- Replaced with a **fail-safe pre-check guard** (`DO $$ ... RAISE EXCEPTION 'DUPLICATE_ACTIVE_TOKENS_DETECTED' ... $$`) before `CREATE UNIQUE INDEX uq_push_tokens_active_token`.
- **Separate Manual Remediation Plan (Only if duplicates ever appear in another environment):**
  1. Run the read-only audit query to count affected groups and inspect `user_id` + `updated_at` (never printing full tokens).
  2. Obtain explicit operator approval.
  3. Deactivate older rows via an explicit, logged one-off remediation script before re-running the index creation.

---

## 4. Existing Trigger Preservation (`public.enforce_notification_update_rules()`)

### 4.1 Live Definition Extracted via `pg_get_functiondef`
```sql
CREATE OR REPLACE FUNCTION public.enforce_notification_update_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only notification read status can be updated by clients'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.is_read = true AND OLD.read_at IS NULL THEN
      NEW.read_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
```

### 4.2 Line-by-Line Preservation Proof
| Existing Behavior | Preserved in Corrected SQL? | Notes |
| --- | --- | --- |
| `SECURITY INVOKER` (default) | **YES** | Explicitly declared `SECURITY INVOKER`. |
| `SET search_path = ''` | **YES** | Identical; `pg_catalog.now()` used safely inside empty `search_path`. |
| `IF auth.role() IN ('authenticated', 'anon')` guard | **YES** | Exact same role check (service_role/triggers still allowed). |
| All 10 immutable columns (`id`, `recipient_id`, `type`, `title`, `body`, `data`, `source_entity_id`, `push_status`, `push_error`, `created_at`) | **YES** | All 10 preserved verbatim + 3 new columns (`dispatch_attempts`, `last_dispatch_attempt_at`, `expo_ticket_id`) appended. |
| Exact error message & SQLSTATE (`42501`) | **YES** | Preserved verbatim. |
| Auto-fill `NEW.read_at := pg_catalog.now()` when `NEW.is_read = true AND OLD.read_at IS NULL` | **YES** | Preserved verbatim. |

---

## 5. Additional Technical & Security Checks

1. **`SECURITY DEFINER` Owner & RLS Bypass:** Migrations in Supabase run as `postgres` (table owner, bypasses RLS). Every `SECURITY DEFINER` RPC explicitly checks `auth.uid() IS NOT NULL`, binds `v_uid := auth.uid()`, never accepts `p_user_id` from clients, and scopes every `SELECT`/`UPDATE`/`INSERT` by `v_uid` or verified challenge ownership.
2. **`pgcrypto` Qualification (`SET search_path = ''`):** Verified `pgcrypto` lives in schema `extensions` on `crlskecxfavjcywlqspl`. All calls MUST be schema-qualified (`extensions.digest(...)`, `extensions.gen_random_bytes(...)`).
3. **Advisory Lock Collision Avoidance:** Uses 64-bit `pg_catalog.hashtextextended(v_token, 2147000101)` with a dedicated non-zero domain seed (`2147000101`), isolating push-token locks from RBAC and other advisory locks.
4. **Attempt Counter Persistence on Wrong Nonce:** `verify_push_token_ownership_challenge` returns structured JSON `{ ok: false, code: 'INVALID_CHALLENGE', attempts_remaining: N }` instead of `RAISE EXCEPTION` on wrong nonce — because raising an exception rolls back the `UPDATE attempts = attempts + 1`!
5. **Token Rotation & Client RPC Failure Handling:**
   - If `register_my_push_token` returns `{ status: "challenge_required" }`, the mobile app triggers the out-of-band challenge dispatch Edge Function and awaits the silent/data push listener to complete `verify_push_token_ownership_challenge`.
   - If an RPC fails due to offline/network error, the mobile app never crashes or blocks login/chat/sign-out, logs a safe non-secret diagnostic code, and retries on next foreground/session sync.

---

## 6. Corrected Final Proposed SQL Migration (FOR REVIEW — NOT EXECUTED)

**Proposed filename:** `supabase/migrations/20261227010000_harden_push_token_ownership_and_dispatch_state.sql`

```sql
-- ============================================================================
-- BIDAL Push Notifications — Phase 2.1: PoP Token Ownership & Dispatch State
-- Migration: 20261227010000_harden_push_token_ownership_and_dispatch_state.sql
--
-- Scope (100% additive, zero automatic data mutation):
--   1. Pre-check guard (no silent deactivation) + partial unique index on active tokens
--   2. public.push_token_ownership_challenges (RLS enabled, zero client grants)
--   3. RPCs:
--      - public.register_my_push_token(...)              [no blind takeover!]
--      - public.deactivate_my_push_token(...)
--      - private.create_push_token_ownership_challenge(...) [service_role/Edge only]
--      - public.verify_push_token_ownership_challenge(...)  [persists failed attempts]
--   4. Additive dispatch columns on public.notifications + preserved update guard
-- ============================================================================

-- 1. Non-destructive pre-check: halt safely if duplicate active tokens exist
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

-- 2. Proof-of-Possession challenge table (strictly server-managed; zero client grants)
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

CREATE INDEX IF NOT EXISTS idx_push_challenges_token_open
  ON public.push_token_ownership_challenges (expo_push_token)
  WHERE consumed_at IS NULL;

ALTER TABLE public.push_token_ownership_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_token_ownership_challenges FROM PUBLIC, anon, authenticated;

-- 3. RPC: public.register_my_push_token (NEVER transfers active token without PoP)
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

  -- Domain-isolated 64-bit per-token advisory lock (seed 2147000101)
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 2147000101));

  -- Check if another user currently holds this token active
  SELECT EXISTS (
    SELECT 1
    FROM public.push_tokens pt
    WHERE pt.expo_push_token = v_token
      AND pt.user_id <> v_uid
      AND pt.is_active = true
  ) INTO v_other_owner_exists;

  IF v_other_owner_exists THEN
    -- Refuse silent takeover: caller must complete out-of-band PoP challenge
    RETURN pg_catalog.jsonb_build_object(
      'status', 'challenge_required',
      'registered', false
    );
  END IF;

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

-- 4. Internal Server-Only Helper: private.create_push_token_ownership_challenge
-- Called ONLY by Edge Function (service_role) after verifying caller JWT.
-- Plaintext nonce is returned ONLY to the Edge Function to push out-of-band via FCM/Expo.
CREATE OR REPLACE FUNCTION private.create_push_token_ownership_challenge(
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
  v_recent_count integer := 0;
  v_nonce text;
  v_hash text;
  v_challenge_id uuid;
  v_expires_at timestamptz := pg_catalog.now() + interval '5 minutes';
BEGIN
  IF p_requester_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_REQUESTER: Requester UUID required.'
      USING ERRCODE = '22023';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$' THEN
    RAISE EXCEPTION 'INVALID_PUSH_TOKEN: Malformed Expo push token.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_token, 2147000101));

  -- Rate limit: max 3 challenges per requester per 15 minutes
  SELECT pg_catalog.count(*)::integer
  INTO v_recent_count
  FROM public.push_token_ownership_challenges c
  WHERE c.requester_user_id = p_requester_user_id
    AND c.created_at >= (pg_catalog.now() - interval '15 minutes');

  IF v_recent_count >= 3 THEN
    RAISE EXCEPTION 'CHALLENGE_RATE_LIMIT_EXCEEDED: Too many ownership challenges.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Expire any previous unconsumed challenges for this token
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

REVOKE ALL ON FUNCTION private.create_push_token_ownership_challenge(uuid, text)
  FROM PUBLIC, anon, authenticated;

-- 5. RPC: public.verify_push_token_ownership_challenge
-- Returns JSON result (does NOT raise on wrong nonce so failed attempt count persists).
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

  -- Proof of Possession verified! Acquire token lock and transfer ownership atomically.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_ch.expo_push_token, 2147000101)
  );

  UPDATE public.push_token_ownership_challenges
  SET consumed_at = pg_catalog.now()
  WHERE id = v_ch.id;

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

-- 6. RPC: public.deactivate_my_push_token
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

-- 7. Additive dispatch tracking columns on public.notifications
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

-- 8. Preserve 100% of existing public.enforce_notification_update_rules() + guard new columns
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

---

## 7. Safe Separated Rollback Plan

### 7.1 Structural Rollback (SAFE — Zero Data Loss, Preserves All Tokens & Dispatch History)
```sql
-- Reverts new RPCs and indexes WITHOUT dropping columns, tables, or altering token states.
DROP FUNCTION IF EXISTS public.verify_push_token_ownership_challenge(uuid, text, text, text);
DROP FUNCTION IF EXISTS private.create_push_token_ownership_challenge(uuid, text);
DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, text);
DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;
DROP INDEX IF EXISTS public.uq_push_tokens_active_token;

-- Restore original 10-column update trigger function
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

### 7.2 Destructive Data/Column Purge (SEPARATE — Requires Explicit Independent Approval)
> **WARNING:** Only execute after archiving/exporting `push_token_ownership_challenges` and verifying zero `'processing'` rows remain.
```sql
-- IRREVERSIBLE: requires explicit separate sign-off
-- DROP TABLE IF EXISTS public.push_token_ownership_challenges;
-- ALTER TABLE public.notifications DROP COLUMN IF EXISTS expo_ticket_id, DROP COLUMN IF EXISTS last_dispatch_attempt_at, DROP COLUMN IF EXISTS dispatch_attempts;
```

---

## 8. Executable Security Test Matrix (For Rolled-Back DB Verification)

1. **Direct Takeover Blocked:** User A owns active `ExponentPushToken[VICTIM1]`. Attacker B calls `register_my_push_token('ExponentPushToken[VICTIM1]', 'android')` → returns `{ status: "challenge_required", registered: false }`; User A's row stays `is_active = true`; Attacker B has `0` active rows.
2. **Wrong Nonce & 3-Strike Lockout:** Attacker B calls `verify_push_token_ownership_challenge` with 3 wrong 64-char hex nonces → attempts persist (`1`, `2`, `3`) and challenge is locked (`consumed_at IS NOT NULL`).
3. **Cross-User Verification Blocked:** User A creates challenge; User C attempts to verify it with valid nonce → rejected (`INVALID_CHALLENGE`).
4. **Expired Challenge Blocked:** Challenge with `expires_at = now() - interval '1 second'` → returns `CHALLENGE_EXPIRED`, ownership unchanged.
5. **Valid PoP Ownership Transfer + Replay Blocked:** User B supplies valid nonce from out-of-band push → User A's row becomes `is_active = false`, User B's row becomes `is_active = true`, `consumed_at` set. Replaying the same `(challenge_id, nonce)` returns `CHALLENGE_ALREADY_USED`.
6. **Challenge Rate Limit (3/15m):** 4th challenge for same requester within 15 minutes raises `P0001 CHALLENGE_RATE_LIMIT_EXCEEDED`.
7. **Multi-Device Preserved:** User A registers `DEV1` and `DEV2` → both remain `is_active = true`.
8. **Pre-SignOut Deactivation:** User A calls `deactivate_my_push_token(DEV1)` → returns `true`; User B calling `register_my_push_token(DEV1)` afterward succeeds directly (`status: "registered"`) without needing a challenge because no other active owner exists!
9. **Trigger Guard Preservation:** Authenticated client attempting `UPDATE notifications SET dispatch_attempts = 0` or `push_status = 'pending'` raises `42501`; `UPDATE notifications SET is_read = true` succeeds and auto-sets `read_at`.

---

## 9. Open Items Remaining (Tracked Explicitly)

1. **Remote Expo Dashboard FCM V1 Service Account Key Confirmation:** Still requires visual confirmation in Expo Dashboard (`omar044/bidal` → Credentials → Android) or live `getExpoPushTokenAsync` test on a fresh EAS build.
2. **Out-of-Band Challenge Dispatch Edge Function (`issue-push-ownership-challenge`):** To be designed & deployed in Phase 3 alongside `dispatch-push-webhook` so `private.create_push_token_ownership_challenge` is called strictly server-side.
3. **Revoking Direct Client `INSERT`/`UPDATE` on `public.push_tokens`:** Deferred until Phase 4 mobile app switches from `.from('push_tokens').upsert(...)` to `.rpc('register_my_push_token', ...)` so existing builds don't break mid-rollout.
