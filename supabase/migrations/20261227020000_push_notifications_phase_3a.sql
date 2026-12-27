-- ============================================================================
-- BIDAL Push Notifications — Phase 3A: Installation-Key PoP & Dispatch State
-- Migration: 20261227020000_push_notifications_phase_3a.sql
--
-- STATUS: CORRECTED PER INDEPENDENT SQL AUDIT — UNAPPLIED, AWAITING RE-AUDIT
--
-- Scope (100% additive; zero automatic data mutation; preserves existing RLS):
--   1. public.device_installations (RLS enabled, service_role only)
--   2. public.push_token_ownership_challenges (RLS enabled, service_role only)
--   3. public.push_delivery_tickets (RLS enabled, service_role only; multi-device
--      + per-attempt claim_token traceability + partial unique ticket indexes)
--   4. public.push_tokens: nullable installation_id FK + duplicate pre-check +
--      uq_push_tokens_active_token (single active owner per Expo Push Token)
--   5. public.notifications: dispatch_attempts, last_dispatch_attempt_at,
--      claim_token (fencing token) + extended push_status check + retry index
--   6. Preserved public.enforce_notification_update_rules() guarding 13 columns
--   7. Deadlock-free RPCs (canonical lock order: L1 User -> L2 Token -> L3 Challenge -> L4 TokenRow)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. public.device_installations (Installation public keys — service_role only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.device_installations (
  id uuid NOT NULL,
  public_key_hex text NOT NULL,
  algorithm text NOT NULL DEFAULT 'ed25519',
  key_version integer NOT NULL DEFAULT 1,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pk_device_installations PRIMARY KEY (id),
  CONSTRAINT chk_device_installations_algorithm CHECK (algorithm IN ('ed25519')),
  CONSTRAINT chk_device_installations_pubkey_hex CHECK (public_key_hex ~ '^[0-9a-f]{64}$'),
  CONSTRAINT chk_device_installations_key_version CHECK (key_version >= 1)
);

ALTER TABLE public.device_installations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.device_installations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.device_installations TO service_role;

-- ----------------------------------------------------------------------------
-- 2. public.push_tokens: installation_id + non-destructive duplicate guard +
--    single-active-owner partial unique index
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.push_tokens
    WHERE is_active = true
    GROUP BY expo_push_token
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_ACTIVE_TOKENS_DETECTED: Resolve duplicate active push_tokens explicitly before applying Phase 3A migration.'
      USING ERRCODE = '23505';
  END IF;
END;
$$;

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS installation_id uuid NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_push_tokens_installation'
      AND conrelid = 'public.push_tokens'::regclass
  ) THEN
    ALTER TABLE public.push_tokens
      ADD CONSTRAINT fk_push_tokens_installation
      FOREIGN KEY (installation_id)
      REFERENCES public.device_installations(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tokens_active_token
  ON public.push_tokens (expo_push_token)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_push_tokens_installation
  ON public.push_tokens (installation_id)
  WHERE installation_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. public.push_token_ownership_challenges (PoP challenges — service_role only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_token_ownership_challenges (
  id uuid NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
  requester_user_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  expo_push_token text NOT NULL,
  nonce_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT pk_push_token_ownership_challenges PRIMARY KEY (id),
  CONSTRAINT fk_push_challenges_requester FOREIGN KEY (requester_user_id)
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_push_challenges_installation FOREIGN KEY (installation_id)
    REFERENCES public.device_installations(id) ON DELETE CASCADE,
  CONSTRAINT chk_push_challenges_token CHECK (
    expo_push_token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$'
  ),
  CONSTRAINT chk_push_challenges_nonce_hash CHECK (nonce_hash ~ '^[0-9a-f]{64}$'),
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
GRANT SELECT, INSERT, UPDATE ON TABLE public.push_token_ownership_challenges TO service_role;

-- ----------------------------------------------------------------------------
-- 4. public.push_delivery_tickets (Per-device, per-attempt Expo ticket & receipt tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_delivery_tickets (
  id uuid NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
  notification_id uuid NOT NULL,
  push_token_id uuid NOT NULL,
  dispatch_attempt integer NOT NULL DEFAULT 1,
  claim_token uuid NULL,
  expo_ticket_id text NULL,
  ticket_status text NOT NULL,
  receipt_status text NOT NULL DEFAULT 'pending',
  error_code text NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  checked_at timestamptz NULL,
  CONSTRAINT pk_push_delivery_tickets PRIMARY KEY (id),
  CONSTRAINT fk_push_tickets_notification FOREIGN KEY (notification_id)
    REFERENCES public.notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_push_tickets_token FOREIGN KEY (push_token_id)
    REFERENCES public.push_tokens(id) ON DELETE CASCADE,
  CONSTRAINT chk_push_tickets_dispatch_attempt CHECK (
    dispatch_attempt >= 1 AND dispatch_attempt <= 10
  ),
  CONSTRAINT chk_push_tickets_ticket_status CHECK (ticket_status IN ('ok', 'error')),
  CONSTRAINT chk_push_tickets_receipt_status CHECK (
    receipt_status IN ('pending', 'ok', 'error', 'not_applicable')
  )
);

CREATE INDEX IF NOT EXISTS idx_push_tickets_notification
  ON public.push_delivery_tickets (notification_id);

CREATE INDEX IF NOT EXISTS idx_push_tickets_pending_receipts
  ON public.push_delivery_tickets (created_at ASC)
  WHERE ticket_status = 'ok' AND receipt_status = 'pending' AND expo_ticket_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tickets_expo_ticket_id
  ON public.push_delivery_tickets (expo_ticket_id)
  WHERE expo_ticket_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_tickets_claim_token_device
  ON public.push_delivery_tickets (notification_id, push_token_id, claim_token)
  WHERE claim_token IS NOT NULL;

ALTER TABLE public.push_delivery_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_delivery_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.push_delivery_tickets TO service_role;

-- ----------------------------------------------------------------------------
-- 5. public.notifications: additive dispatch & fencing columns + preserved guard
-- ----------------------------------------------------------------------------
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dispatch_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_dispatch_attempt_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS claim_token uuid NULL;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_push_status_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_push_status_check
  CHECK (push_status IN ('pending', 'processing', 'sent', 'skipped', 'failed'));

CREATE INDEX IF NOT EXISTS idx_notifications_pending_dispatch
  ON public.notifications (created_at DESC)
  WHERE push_status IN ('pending', 'processing', 'failed') AND dispatch_attempts < 3;

-- Preserves 100% of existing public.enforce_notification_update_rules() behavior
-- (SECURITY INVOKER, empty search_path, 10 existing immutable columns, read_at auto-fill)
-- and adds immutable protection for the 3 new dispatch/fencing columns.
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
       OR NEW.claim_token IS DISTINCT FROM OLD.claim_token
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

-- ----------------------------------------------------------------------------
-- 6. User RPCs (authenticated ONLY)
-- ----------------------------------------------------------------------------

-- 6a. public.register_my_push_token (Lock Order: L2 -> L4; mandatory installation_id; NEVER blind-transfers)
CREATE OR REPLACE FUNCTION public.register_my_push_token(
  p_expo_push_token text,
  p_platform text,
  p_installation_id uuid,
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

  IF p_installation_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INSTALLATION: Device installation UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$' THEN
    RAISE EXCEPTION 'INVALID_PUSH_TOKEN: Malformed Expo push token.'
      USING ERRCODE = '22023';
  END IF;

  IF v_platform NOT IN ('android', 'ios', 'web') THEN
    RAISE EXCEPTION 'INVALID_PLATFORM: Unsupported platform.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.device_installations di
    WHERE di.id = p_installation_id
      AND di.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'INVALID_INSTALLATION: Device installation is unregistered or revoked.'
      USING ERRCODE = '22023';
  END IF;

  -- Level 2: Per-token advisory lock (seed 2147000101)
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

  -- Level 4: Upsert for authenticated caller
  INSERT INTO public.push_tokens (
    user_id,
    expo_push_token,
    platform,
    installation_id,
    device_name,
    is_active,
    last_used_at,
    updated_at
  )
  VALUES (
    v_uid,
    v_token,
    v_platform,
    p_installation_id,
    v_device,
    true,
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT ON CONSTRAINT push_tokens_user_token_unique
  DO UPDATE SET
    platform = EXCLUDED.platform,
    installation_id = EXCLUDED.installation_id,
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
    'installation_id', v_row.installation_id,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.register_my_push_token(text, text, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_my_push_token(text, text, uuid, text)
  TO authenticated;

-- 6b. public.deactivate_my_push_token (Lock Order: L2 -> L4)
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

-- ----------------------------------------------------------------------------
-- 7. Internal Service RPCs (service_role ONLY — ZERO anon/authenticated grants)
-- ----------------------------------------------------------------------------

-- 7a. public.service_register_device_installation (concurrency-safe idempotent first-time insert)
CREATE OR REPLACE FUNCTION public.service_register_device_installation(
  p_installation_id uuid,
  p_public_key_hex text,
  p_algorithm text DEFAULT 'ed25519'
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pubkey text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_public_key_hex, '')));
  v_alg text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_algorithm, 'ed25519')));
  v_inserted integer := 0;
  v_existing public.device_installations%ROWTYPE;
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_installation_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INSTALLATION_ID: UUID required.'
      USING ERRCODE = '22023';
  END IF;

  IF v_alg <> 'ed25519' OR v_pubkey !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_PUBLIC_KEY: Expected 64-char hex Ed25519 public key.'
      USING ERRCODE = '22023';
  END IF;

  -- Race-safe idempotent first insert (prevents 23505 on simultaneous first-time calls)
  INSERT INTO public.device_installations (id, public_key_hex, algorithm)
  VALUES (p_installation_id, v_pubkey, v_alg)
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 1 THEN
    RETURN pg_catalog.jsonb_build_object(
      'id', p_installation_id,
      'key_version', 1,
      'already_registered', false
    );
  END IF;

  SELECT *
  INTO v_existing
  FROM public.device_installations di
  WHERE di.id = p_installation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INSTALLATION_REGISTRATION_RACE: Retry installation registration.'
      USING ERRCODE = '40001';
  END IF;

  IF v_existing.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INSTALLATION_REVOKED: Installation has been revoked.'
      USING ERRCODE = '42501';
  END IF;

  IF v_existing.public_key_hex <> v_pubkey THEN
    RAISE EXCEPTION 'INSTALLATION_KEY_CONFLICT: Cannot silently overwrite existing public key.'
      USING ERRCODE = '23505';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_existing.id,
    'key_version', v_existing.key_version,
    'already_registered', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_register_device_installation(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_register_device_installation(uuid, text, text)
  TO service_role;

-- 7b. public.service_create_push_ownership_challenge (Lock Order: L1 -> L2 -> L3)
CREATE OR REPLACE FUNCTION public.service_create_push_ownership_challenge(
  p_requester_user_id uuid,
  p_installation_id uuid,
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
  v_pubkey text;
  v_owner_installation_id uuid;
  v_user_recent_count integer := 0;
  v_token_cooldown_hit boolean := false;
  v_nonce text;
  v_nonce_hash text;
  v_challenge_id uuid;
  v_expires_at timestamptz := pg_catalog.now() + interval '120 seconds';
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_requester_user_id IS NULL OR p_installation_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PARAMETERS: Requester and installation UUIDs required.'
      USING ERRCODE = '22023';
  END IF;

  IF v_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$' THEN
    RAISE EXCEPTION 'INVALID_PUSH_TOKEN: Malformed Expo push token.'
      USING ERRCODE = '22023';
  END IF;

  -- Level 1: User-level rate-limit lock (seed 2147000201)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_requester_user_id::text, 2147000201)
  );

  -- Level 2: Token-level ownership lock (seed 2147000101)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_token, 2147000101)
  );

  -- Verify installation exists and is not revoked
  SELECT di.public_key_hex
  INTO v_pubkey
  FROM public.device_installations di
  WHERE di.id = p_installation_id
    AND di.revoked_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_INSTALLATION: Device installation not found or revoked.'
      USING ERRCODE = '42501';
  END IF;

  -- Confirm token is actively owned by another account AND bound to this same installation
  SELECT pt.installation_id
  INTO v_owner_installation_id
  FROM public.push_tokens pt
  WHERE pt.expo_push_token = v_token
    AND pt.user_id <> p_requester_user_id
    AND pt.is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHALLENGE_NOT_REQUIRED: Token is not actively owned by another account.'
      USING ERRCODE = '22023';
  END IF;

  IF v_owner_installation_id IS DISTINCT FROM p_installation_id THEN
    RAISE EXCEPTION 'INSTALLATION_MISMATCH: Token belongs to a different physical installation.'
      USING ERRCODE = '42501';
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

  -- Per-token cooldown: max 1 challenge per 60 seconds (serialized under L2)
  SELECT EXISTS (
    SELECT 1
    FROM public.push_token_ownership_challenges c
    WHERE c.expo_push_token = v_token
      AND c.created_at >= (pg_catalog.now() - interval '60 seconds')
  ) INTO v_token_cooldown_hit;

  IF v_token_cooldown_hit THEN
    RAISE EXCEPTION 'TOKEN_CHALLENGE_COOLDOWN: Wait 60 seconds before issuing another challenge for this token.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Level 3: Expire any open challenges for this token
  UPDATE public.push_token_ownership_challenges
  SET consumed_at = pg_catalog.now()
  WHERE expo_push_token = v_token
    AND consumed_at IS NULL;

  v_nonce := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_nonce_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_nonce, 'UTF8'), 'sha256'),
    'hex'
  );

  INSERT INTO public.push_token_ownership_challenges (
    requester_user_id,
    installation_id,
    expo_push_token,
    nonce_hash,
    expires_at
  )
  VALUES (
    p_requester_user_id,
    p_installation_id,
    v_token,
    v_nonce_hash,
    v_expires_at
  )
  RETURNING id INTO v_challenge_id;

  RETURN pg_catalog.jsonb_build_object(
    'challenge_id', v_challenge_id,
    'nonce', v_nonce,
    'expires_at', v_expires_at,
    'public_key_hex', v_pubkey
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_create_push_ownership_challenge(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_create_push_ownership_challenge(uuid, uuid, text)
  TO service_role;

-- 7c. public.service_complete_push_ownership_transfer (Lock Order: L2 -> L3 -> L4)
--     Called ONLY by Edge Function after Ed25519 signature verification via Web Crypto.
--     Re-checks device_installations.revoked_at IS NULL under L2 before transferring.
CREATE OR REPLACE FUNCTION public.service_complete_push_ownership_transfer(
  p_challenge_id uuid,
  p_requester_user_id uuid,
  p_nonce text,
  p_signature_valid boolean,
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
  v_nonce text := pg_catalog.btrim(COALESCE(p_nonce, ''));
  v_platform text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_platform, '')));
  v_device text := NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_device_name, '')), 120), '');
  v_lookup_token text;
  v_lookup_requester uuid;
  v_ch public.push_token_ownership_challenges%ROWTYPE;
  v_submitted_hash text;
  v_row public.push_tokens%ROWTYPE;
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_challenge_id IS NULL OR p_requester_user_id IS NULL OR pg_catalog.char_length(v_nonce) <> 64 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHALLENGE');
  END IF;

  IF v_platform NOT IN ('android', 'ios', 'web') THEN
    RAISE EXCEPTION 'INVALID_PLATFORM: Unsupported platform.'
      USING ERRCODE = '22023';
  END IF;

  -- Non-locking lookup to preserve strict L2 -> L3 -> L4 lock order (no AB-BA deadlock)
  SELECT c.expo_push_token, c.requester_user_id
  INTO v_lookup_token, v_lookup_requester
  FROM public.push_token_ownership_challenges c
  WHERE c.id = p_challenge_id;

  IF NOT FOUND OR v_lookup_requester <> p_requester_user_id THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INVALID_CHALLENGE');
  END IF;

  -- Level 2: Token lock
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_lookup_token, 2147000101)
  );

  -- Level 3: Challenge row lock
  SELECT *
  INTO v_ch
  FROM public.push_token_ownership_challenges c
  WHERE c.id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND OR v_ch.requester_user_id <> p_requester_user_id THEN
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

  -- Re-verify installation still exists and has NOT been revoked since challenge issuance (AUDIT-M01)
  IF NOT EXISTS (
    SELECT 1
    FROM public.device_installations di
    WHERE di.id = v_ch.installation_id
      AND di.revoked_at IS NULL
  ) THEN
    UPDATE public.push_token_ownership_challenges
    SET consumed_at = pg_catalog.now()
    WHERE id = v_ch.id;
    RETURN pg_catalog.jsonb_build_object('ok', false, 'code', 'INSTALLATION_REVOKED');
  END IF;

  v_submitted_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_nonce, 'UTF8'), 'sha256'),
    'hex'
  );

  IF v_submitted_hash <> v_ch.nonce_hash OR p_signature_valid IS DISTINCT FROM true THEN
    UPDATE public.push_token_ownership_challenges
    SET
      attempts = attempts + 1,
      consumed_at = CASE WHEN attempts + 1 >= 3 THEN pg_catalog.now() ELSE NULL END
    WHERE id = v_ch.id;

    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'code', 'INVALID_SIGNATURE',
      'attempts_remaining', GREATEST(0, 3 - (v_ch.attempts + 1))
    );
  END IF;

  -- Atomic consumption + ownership transfer (L3 -> L4)
  UPDATE public.push_token_ownership_challenges
  SET consumed_at = pg_catalog.now()
  WHERE id = v_ch.id;

  UPDATE public.push_tokens
  SET
    is_active = false,
    updated_at = pg_catalog.now()
  WHERE expo_push_token = v_ch.expo_push_token
    AND user_id <> p_requester_user_id
    AND is_active = true;

  INSERT INTO public.push_tokens (
    user_id,
    expo_push_token,
    platform,
    installation_id,
    device_name,
    is_active,
    last_used_at,
    updated_at
  )
  VALUES (
    p_requester_user_id,
    v_ch.expo_push_token,
    v_platform,
    v_ch.installation_id,
    v_device,
    true,
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT ON CONSTRAINT push_tokens_user_token_unique
  DO UPDATE SET
    platform = EXCLUDED.platform,
    installation_id = EXCLUDED.installation_id,
    device_name = EXCLUDED.device_name,
    is_active = true,
    last_used_at = pg_catalog.now(),
    updated_at = pg_catalog.now()
  RETURNING * INTO v_row;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'status', 'registered',
    'id', v_row.id,
    'installation_id', v_row.installation_id,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text)
  TO service_role;

-- 7d. public.service_claim_notification_for_dispatch (Atomic Claim + Fencing Token + Failed Retry)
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
  v_claim_token uuid := pg_catalog.gen_random_uuid();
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
    last_dispatch_attempt_at = pg_catalog.now(),
    claim_token = v_claim_token
  WHERE n.id = p_notification_id
    AND n.created_at >= (pg_catalog.now() - interval '24 hours')
    AND n.dispatch_attempts < 3
    AND (
      n.push_status = 'pending'
      OR (
        n.push_status IN ('processing', 'failed')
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
    'dispatch_attempts', v_row.dispatch_attempts,
    'claim_token', v_row.claim_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_claim_notification_for_dispatch(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_claim_notification_for_dispatch(uuid)
  TO service_role;

-- 7e. public.service_finalize_notification_dispatch (Fenced One-Way Completion Out of 'processing')
CREATE OR REPLACE FUNCTION public.service_finalize_notification_dispatch(
  p_notification_id uuid,
  p_claim_token uuid,
  p_final_status text,
  p_push_error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  IF pg_catalog.current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN: service_role required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_final_status NOT IN ('sent', 'skipped', 'failed') THEN
    RAISE EXCEPTION 'INVALID_FINAL_STATUS: Must be sent, skipped, or failed.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.notifications
  SET
    push_status = p_final_status,
    push_error = p_push_error
  WHERE id = p_notification_id
    AND claim_token = p_claim_token
    AND push_status = 'processing';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.service_finalize_notification_dispatch(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_finalize_notification_dispatch(uuid, uuid, text, text)
  TO service_role;
