-- ============================================================================
-- BIDAL Admin Dashboard — Task 5 Follow-up Fix
-- Migration: 20261226143500_fix_admin_manage_on_conflict.sql
--
-- Fixes PL/pgSQL 42702 ambiguity on `ON CONFLICT (user_id)` inside
-- `public.admin_manage_admin_user` (where `RETURNS TABLE (user_id ...)`
-- introduces an output variable named `user_id`) by using
-- `ON CONFLICT ON CONSTRAINT pk_admin_users`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_manage_admin_user(
  p_target_user_id uuid,
  p_role text,
  p_is_active boolean,
  p_reason text
)
RETURNS TABLE (
  user_id uuid,
  role text,
  is_active boolean,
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
  v_existing public.admin_users%ROWTYPE;
  v_has_existing boolean := false;
  v_active_super_admin_count integer := 0;
  v_action text;
  v_deactivated_at timestamptz;
BEGIN
  SET LOCAL lock_timeout = '5s';

  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('admins.manage') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks admins.manage permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_USER_ID: Target user UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_role IS NULL OR p_role NOT IN ('super_admin', 'moderator', 'support', 'analyst') THEN
    RAISE EXCEPTION 'INVALID_ADMIN_ROLE: Role must be super_admin, moderator, support, or analyst.'
      USING ERRCODE = '22023';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'INVALID_ACTIVE_FLAG: is_active must be boolean.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_clean_reason) < 3 OR pg_catalog.char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REASON: Reason must be between 3 and 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_actor_id = p_target_user_id THEN
    RAISE EXCEPTION 'SELF_ADMIN_MODIFICATION_FORBIDDEN: Administrators cannot modify their own role or active status.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_target_user_id) THEN
    RAISE EXCEPTION 'TARGET_USER_NOT_FOUND: Target account does not exist in auth.users.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(7421001, 1);

  SELECT *
  INTO v_existing
  FROM public.admin_users au
  WHERE au.user_id = p_target_user_id;

  v_has_existing := FOUND;

  IF v_has_existing
     AND v_existing.role = 'super_admin'
     AND v_existing.is_active = true
     AND (p_role <> 'super_admin' OR p_is_active = false)
  THEN
    SELECT pg_catalog.count(*)::integer
    INTO v_active_super_admin_count
    FROM public.admin_users au
    WHERE au.role = 'super_admin'
      AND au.is_active = true;

    IF v_active_super_admin_count <= 1 THEN
      RAISE EXCEPTION 'LAST_SUPER_ADMIN_PROTECTED: Cannot demote or deactivate the last active super_admin.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_is_active THEN
    v_deactivated_at := NULL;
  ELSE
    v_deactivated_at := COALESCE(
      CASE WHEN v_has_existing THEN v_existing.deactivated_at ELSE NULL END,
      pg_catalog.now()
    );
  END IF;

  IF NOT v_has_existing THEN
    v_action := 'admin.grant';
  ELSIF v_existing.is_active = true AND p_is_active = false THEN
    v_action := 'admin.deactivate';
  ELSIF v_existing.is_active = false AND p_is_active = true THEN
    v_action := 'admin.activate';
  ELSE
    v_action := 'admin.role_change';
  END IF;

  INSERT INTO public.admin_users (
    user_id,
    role,
    is_active,
    created_by,
    deactivated_at
  )
  VALUES (
    p_target_user_id,
    p_role,
    p_is_active,
    v_actor_id,
    v_deactivated_at
  )
  ON CONFLICT ON CONSTRAINT pk_admin_users DO UPDATE
    SET role = EXCLUDED.role,
        is_active = EXCLUDED.is_active,
        deactivated_at = EXCLUDED.deactivated_at,
        updated_at = pg_catalog.now();

  PERFORM private.write_admin_audit_log(
    v_action,
    'admin_user',
    p_target_user_id,
    v_clean_reason,
    pg_catalog.jsonb_build_object(
      'previous_role', CASE WHEN v_has_existing THEN v_existing.role ELSE NULL END,
      'new_role', p_role,
      'previous_is_active', CASE WHEN v_has_existing THEN v_existing.is_active ELSE NULL END,
      'new_is_active', p_is_active
    )
  );

  RETURN QUERY
  SELECT au.user_id, au.role, au.is_active, au.updated_at
  FROM public.admin_users au
  WHERE au.user_id = p_target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_admin_user(uuid, text, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_admin_user(uuid, text, boolean, text)
  TO authenticated;
