-- ============================================================================
-- BIDAL Admin Dashboard — Task 8: User Management & Moderation Support
-- Migration: 20261226152000_add_user_moderation_support.sql
--
-- Scope (Additive — preserves mobile app compatibility & zero account deletion):
--   1. Add account_status, suspended_at, suspension_reason to public.profiles
--   2. Protect account moderation columns against direct client UPDATEs
--   3. Add audited, least-privilege RPCs:
--      - public.admin_list_users (requires users.read)
--      - public.admin_get_user_detail (requires users.read)
--      - public.admin_set_user_account_status (requires users.suspend + atomic audit)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.profiles with account moderation columns
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS suspension_reason text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_account_status'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_account_status
      CHECK (account_status IN ('active', 'suspended', 'banned'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_suspension_reason_len'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_suspension_reason_len
      CHECK (
        suspension_reason IS NULL
        OR char_length(btrim(suspension_reason)) BETWEEN 3 AND 500
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_account_status_consistency'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_account_status_consistency
      CHECK (
        (account_status = 'active' AND suspended_at IS NULL AND suspension_reason IS NULL)
        OR (account_status IN ('suspended', 'banned') AND suspended_at IS NOT NULL AND suspension_reason IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_account_status_created
  ON public.profiles (account_status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Trigger preventing non-RPC modification of account moderation columns
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.protect_profile_account_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (
    NEW.account_status IS DISTINCT FROM OLD.account_status
    OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
    OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
  ) AND pg_catalog.current_setting('bidal.allow_account_status_write', true) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'FORBIDDEN: account_status fields can only be modified via authorized moderation RPCs.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.protect_profile_account_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_protect_account_status ON public.profiles;
CREATE TRIGGER trg_profiles_protect_account_status
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_profile_account_status();

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_list_users (requires users.read; zero PII/secrets)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_governorate text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_page_size integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 20)));
  v_offset integer := (v_page - 1) * v_page_size;
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_status text := NULLIF(pg_catalog.btrim(COALESCE(p_status, '')), '');
  v_gov text := NULLIF(pg_catalog.btrim(COALESCE(p_governorate, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('users.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks users.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('active', 'suspended', 'banned') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FILTER: Status must be active, suspended, or banned.'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.profiles p
  WHERE (v_status IS NULL OR p.account_status = v_status)
    AND (v_gov IS NULL OR p.governorate = v_gov)
    AND (
      v_search IS NULL
      OR p.full_name ILIKE '%' || v_search || '%'
      OR COALESCE(p.governorate, '') ILIKE '%' || v_search || '%'
      OR COALESCE(p.city, '') ILIKE '%' || v_search || '%'
      OR p.id::text = v_search
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'full_name', row_data.full_name,
        'governorate', row_data.governorate,
        'city', row_data.city,
        'education_stage', row_data.education_stage,
        'grade_level', row_data.grade_level,
        'avatar_url', row_data.avatar_url,
        'account_status', row_data.account_status,
        'suspended_at', row_data.suspended_at,
        'created_at', row_data.created_at,
        'listings_count', row_data.listings_count,
        'reports_against_count', row_data.reports_against_count
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      p.id,
      p.full_name,
      p.governorate,
      p.city,
      p.education_stage,
      p.grade_level,
      p.avatar_url,
      p.account_status,
      p.suspended_at,
      p.created_at,
      (SELECT pg_catalog.count(*)::integer FROM public.listings l WHERE l.owner_id = p.id) AS listings_count,
      (SELECT pg_catalog.count(*)::integer FROM public.reports r WHERE r.target_user_id = p.id) AS reports_against_count
    FROM public.profiles p
    WHERE (v_status IS NULL OR p.account_status = v_status)
      AND (v_gov IS NULL OR p.governorate = v_gov)
      AND (
        v_search IS NULL
        OR p.full_name ILIKE '%' || v_search || '%'
        OR COALESCE(p.governorate, '') ILIKE '%' || v_search || '%'
        OR COALESCE(p.city, '') ILIKE '%' || v_search || '%'
        OR p.id::text = v_search
      )
    ORDER BY p.created_at DESC, p.id ASC
    LIMIT v_page_size
    OFFSET v_offset
  ) row_data;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_get_user_detail (requires users.read; zero PII/secrets)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_get_user_detail(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_admin_role text := NULL;
  v_activity jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('users.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks users.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_USER_ID: User UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT au.role
  INTO v_admin_role
  FROM public.admin_users au
  WHERE au.user_id = p_user_id
    AND au.is_active = true;

  SELECT pg_catalog.jsonb_build_object(
    'total_listings', (SELECT pg_catalog.count(*)::integer FROM public.listings l WHERE l.owner_id = p_user_id),
    'active_listings', (SELECT pg_catalog.count(*)::integer FROM public.listings l WHERE l.owner_id = p_user_id AND l.status = 'active'),
    'completed_transactions', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE (t.seller_id = p_user_id OR t.buyer_id = p_user_id)
        AND t.status = 'completed'
    ),
    'reports_against_count', (SELECT pg_catalog.count(*)::integer FROM public.reports r WHERE r.target_user_id = p_user_id),
    'reports_filed_count', (SELECT pg_catalog.count(*)::integer FROM public.reports r WHERE r.reporter_id = p_user_id),
    'ratings_count', COALESCE((SELECT s.ratings_count FROM public.seller_rating_summaries s WHERE s.seller_id = p_user_id), 0),
    'average_rating', (SELECT s.average_rating FROM public.seller_rating_summaries s WHERE s.seller_id = p_user_id)
  ) INTO v_activity;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_profile.id,
    'full_name', v_profile.full_name,
    'governorate', v_profile.governorate,
    'city', v_profile.city,
    'education_stage', v_profile.education_stage,
    'grade_level', v_profile.grade_level,
    'bio', v_profile.bio,
    'avatar_url', v_profile.avatar_url,
    'account_status', v_profile.account_status,
    'suspended_at', v_profile.suspended_at,
    'suspension_reason', v_profile.suspension_reason,
    'created_at', v_profile.created_at,
    'updated_at', v_profile.updated_at,
    'is_active_admin', (v_admin_role IS NOT NULL),
    'activity', v_activity
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_user_detail(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_user_detail(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.admin_set_user_account_status (requires users.suspend + audit)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_set_user_account_status(
  p_target_user_id uuid,
  p_status text,
  p_reason text
)
RETURNS TABLE (
  user_id uuid,
  account_status text,
  suspended_at timestamptz,
  suspension_reason text,
  updated_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_clean_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_existing public.profiles%ROWTYPE;
  v_target_is_super_admin boolean := false;
  v_action text;
  v_next_suspended_at timestamptz;
  v_next_reason text;
BEGIN
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('users.suspend') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks users.suspend permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_USER_ID: Target user UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('active', 'suspended', 'banned') THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_STATUS: Status must be active, suspended, or banned.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_clean_reason) < 3 OR pg_catalog.char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REASON: Reason must be between 3 and 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_actor_id = p_target_user_id THEN
    RAISE EXCEPTION 'SELF_MODERATION_FORBIDDEN: Administrators cannot suspend or ban their own account.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.profiles p
  WHERE p.id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_USER_NOT_FOUND: Target profile does not exist.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Prevent suspending or banning an active super_admin account
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = p_target_user_id
      AND au.role = 'super_admin'
      AND au.is_active = true
  ) INTO v_target_is_super_admin;

  IF v_target_is_super_admin AND p_status <> 'active' THEN
    RAISE EXCEPTION 'SUPER_ADMIN_MODERATION_FORBIDDEN: Active super_admin accounts cannot be suspended or banned here.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status = 'active' THEN
    v_next_suspended_at := NULL;
    v_next_reason := NULL;
    v_action := 'user.unsuspend';
  ELSIF p_status = 'banned' THEN
    v_next_suspended_at := pg_catalog.now();
    v_next_reason := v_clean_reason;
    v_action := 'user.ban';
  ELSE
    v_next_suspended_at := pg_catalog.now();
    v_next_reason := v_clean_reason;
    v_action := 'user.suspend';
  END IF;

  PERFORM pg_catalog.set_config('bidal.allow_account_status_write', 'true', true);

  UPDATE public.profiles p
  SET account_status = p_status,
      suspended_at = v_next_suspended_at,
      suspension_reason = v_next_reason,
      updated_at = pg_catalog.now()
  WHERE p.id = p_target_user_id;

  PERFORM private.write_admin_audit_log(
    v_action,
    'profile',
    p_target_user_id,
    v_clean_reason,
    pg_catalog.jsonb_build_object(
      'previous_status', v_existing.account_status,
      'new_status', p_status
    )
  );

  RETURN QUERY
  SELECT p.id, p.account_status, p.suspended_at, p.suspension_reason, p.updated_at
  FROM public.profiles p
  WHERE p.id = p_target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_account_status(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_account_status(uuid, text, text)
  TO authenticated;
