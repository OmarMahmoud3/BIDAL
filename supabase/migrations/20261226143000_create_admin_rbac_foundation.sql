-- ============================================================================
-- BIDAL Admin Dashboard — Task 5: Admin RBAC & Audit Logging Foundation
-- Migration: 20261226143000_create_admin_rbac_foundation.sql
--
-- Scope (100% additive — zero modifications to existing mobile tables/policies):
--   1. public.admin_users (ON DELETE RESTRICT, deactivated_at consistency check)
--   2. public.admin_role_permissions (4 roles x 18 permissions; explicit DENY messages.read)
--   3. public.admin_audit_logs (append-only triggers for UPDATE/DELETE/TRUNCATE)
--   4. Hardened private.* & public.* SECURITY DEFINER functions (SET search_path = '')
--   5. Advisory transaction lock (7421001, 1) protecting last active super_admin
--   6. Strict least-privilege grants & RLS policies
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid NOT NULL,
  role text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz NULL,
  CONSTRAINT pk_admin_users PRIMARY KEY (user_id),
  CONSTRAINT fk_admin_users_user_id FOREIGN KEY (user_id)
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_admin_users_created_by FOREIGN KEY (created_by)
    REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_admin_users_role CHECK (
    role IN ('super_admin', 'moderator', 'support', 'analyst')
  ),
  CONSTRAINT chk_admin_users_deactivated_consistency CHECK (
    (is_active = true AND deactivated_at IS NULL)
    OR (is_active = false AND deactivated_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_admin_users_role_active
  ON public.admin_users (role, is_active);

CREATE INDEX IF NOT EXISTS idx_admin_users_active_super_admins
  ON public.admin_users (user_id)
  WHERE role = 'super_admin' AND is_active = true;

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  role text NOT NULL,
  permission text NOT NULL,
  CONSTRAINT pk_admin_role_permissions PRIMARY KEY (role, permission),
  CONSTRAINT chk_admin_role_permissions_role CHECK (
    role IN ('super_admin', 'moderator', 'support', 'analyst')
  ),
  CONSTRAINT chk_admin_role_permissions_nonempty CHECK (
    char_length(trim(permission)) > 0
  ),
  CONSTRAINT chk_admin_role_permissions_no_private_messages CHECK (
    permission <> 'messages.read'
  )
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NULL,
  reason text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_admin_audit_logs PRIMARY KEY (id),
  CONSTRAINT fk_admin_audit_logs_actor_id FOREIGN KEY (actor_id)
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  CONSTRAINT chk_admin_audit_logs_actor_role CHECK (
    actor_role IN ('super_admin', 'moderator', 'support', 'analyst')
  ),
  CONSTRAINT chk_admin_audit_logs_action_format CHECK (
    action ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'
  ),
  CONSTRAINT chk_admin_audit_logs_entity_type CHECK (
    char_length(trim(entity_type)) BETWEEN 2 AND 64
  ),
  CONSTRAINT chk_admin_audit_logs_reason_len CHECK (
    reason IS NULL OR char_length(trim(reason)) BETWEEN 3 AND 500
  ),
  CONSTRAINT chk_admin_audit_logs_metadata_object CHECK (
    jsonb_typeof(metadata) = 'object'
  )
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity
  ON public.admin_audit_logs (entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor_created
  ON public.admin_audit_logs (actor_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Seed Approved Permission Matrix (4 Roles x 18 Permissions; NO messages.read)
-- ----------------------------------------------------------------------------

INSERT INTO public.admin_role_permissions (role, permission)
VALUES
  -- super_admin (18 permissions)
  ('super_admin', 'overview.read'),
  ('super_admin', 'analytics.read'),
  ('super_admin', 'users.read'),
  ('super_admin', 'users.suspend'),
  ('super_admin', 'listings.read'),
  ('super_admin', 'listings.moderate'),
  ('super_admin', 'categories.read'),
  ('super_admin', 'categories.manage'),
  ('super_admin', 'reports.read'),
  ('super_admin', 'reports.resolve'),
  ('super_admin', 'transactions.read'),
  ('super_admin', 'ratings.read'),
  ('super_admin', 'notifications.send'),
  ('super_admin', 'admins.read'),
  ('super_admin', 'admins.manage'),
  ('super_admin', 'audit_logs.read'),
  ('super_admin', 'settings.read'),
  ('super_admin', 'settings.manage'),

  -- moderator (11 permissions)
  ('moderator', 'overview.read'),
  ('moderator', 'users.read'),
  ('moderator', 'users.suspend'),
  ('moderator', 'listings.read'),
  ('moderator', 'listings.moderate'),
  ('moderator', 'categories.read'),
  ('moderator', 'reports.read'),
  ('moderator', 'reports.resolve'),
  ('moderator', 'transactions.read'),
  ('moderator', 'ratings.read'),
  ('moderator', 'notifications.send'),

  -- support (8 permissions)
  ('support', 'overview.read'),
  ('support', 'users.read'),
  ('support', 'listings.read'),
  ('support', 'categories.read'),
  ('support', 'reports.read'),
  ('support', 'transactions.read'),
  ('support', 'ratings.read'),
  ('support', 'notifications.send'),

  -- analyst (3 permissions)
  ('analyst', 'overview.read'),
  ('analyst', 'analytics.read'),
  ('analyst', 'categories.read')
ON CONFLICT (role, permission) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Trigger Functions & Triggers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.set_admin_users_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_admin_users_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_admin_users_set_updated_at ON public.admin_users;
CREATE TRIGGER trg_admin_users_set_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW
  EXECUTE FUNCTION private.set_admin_users_updated_at();

CREATE OR REPLACE FUNCTION private.prevent_admin_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'ADMIN_AUDIT_LOGS_IMMUTABLE: admin_audit_logs is append-only and cannot be modified, deleted, or truncated.'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_admin_audit_log_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_prevent_update_delete ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_prevent_update_delete
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_admin_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_admin_audit_logs_prevent_truncate ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_prevent_truncate
  BEFORE TRUNCATE ON public.admin_audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.prevent_admin_audit_log_mutation();

-- ----------------------------------------------------------------------------
-- 4. Hardened Authorization & Audit Functions
-- ----------------------------------------------------------------------------

-- Zero-user-id-argument RLS helper: caller can ONLY check their own active admin status.
CREATE OR REPLACE FUNCTION private.current_user_is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE au.user_id = auth.uid()
        AND au.is_active = true
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.current_user_is_active_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_is_active_admin() TO authenticated;

-- Zero-user-id-argument RLS helper: caller can ONLY check their own permissions.
CREATE OR REPLACE FUNCTION private.current_user_has_admin_permission(p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR p_permission IS NULL
      OR pg_catalog.btrim(p_permission) = ''
      OR p_permission = 'messages.read'
    THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.admin_users au
      INNER JOIN public.admin_role_permissions arp
        ON arp.role = au.role
      WHERE au.user_id = auth.uid()
        AND au.is_active = true
        AND arp.permission = p_permission
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.current_user_has_admin_permission(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_has_admin_permission(text) TO authenticated;

-- Internal reusable audit writer: strictly uncallable by PUBLIC, anon, or authenticated.
CREATE OR REPLACE FUNCTION private.write_admin_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_clean_metadata jsonb := COALESCE(p_metadata, '{}'::jsonb);
  v_clean_reason text := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
  v_log_id uuid;
  v_key text;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED_ACTOR: auth.uid() is required for audit logging.'
      USING ERRCODE = '42501';
  END IF;

  SELECT au.role
  INTO v_actor_role
  FROM public.admin_users au
  WHERE au.user_id = v_actor_id
    AND au.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_ACTIVE_ADMIN: Only active administrators may produce audit records.'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.jsonb_typeof(v_clean_metadata) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_AUDIT_METADATA: metadata must be a JSON object.'
      USING ERRCODE = '22023';
  END IF;

  -- Reject forbidden secret/credential keys at top level of metadata
  FOR v_key IN SELECT key FROM pg_catalog.jsonb_object_keys(v_clean_metadata) AS key
  LOOP
    IF pg_catalog.lower(v_key) IN (
      'password',
      'token',
      'secret',
      'access_token',
      'refresh_token',
      'authorization',
      'cookie',
      'service_role'
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN_AUDIT_METADATA_KEY: Sensitive key "%" is not allowed in audit metadata.', v_key
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    reason,
    metadata
  )
  VALUES (
    v_actor_id,
    v_actor_role,
    p_action,
    p_entity_type,
    p_entity_id,
    v_clean_reason,
    v_clean_metadata
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

REVOKE ALL ON FUNCTION private.write_admin_audit_log(text, text, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;

-- Public RPC: returns caller's own verified admin context (or 0 rows if not an active admin).
CREATE OR REPLACE FUNCTION public.get_my_admin_context()
RETURNS TABLE (
  user_id uuid,
  role text,
  is_active boolean,
  permissions text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    au.user_id,
    au.role,
    au.is_active,
    COALESCE(
      pg_catalog.array_agg(arp.permission ORDER BY arp.permission)
        FILTER (WHERE arp.permission IS NOT NULL),
      ARRAY[]::text[]
    ) AS permissions
  FROM public.admin_users au
  LEFT JOIN public.admin_role_permissions arp
    ON arp.role = au.role
  WHERE au.user_id = auth.uid()
    AND au.is_active = true
  GROUP BY au.user_id, au.role, au.is_active;
$$;

REVOKE ALL ON FUNCTION public.get_my_admin_context() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_admin_context() TO authenticated;

-- Public RPC: audited admin roster management (super_admin with admins.manage only).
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
  -- Bounded deterministic wait on the global RBAC advisory lock
  SET LOCAL lock_timeout = '5s';

  -- 1. Authenticate & authorize caller strictly from server-verified identity
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('admins.manage') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks admins.manage permission.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Validate inputs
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

  -- 3. Block self-escalation, self-demotion, and self-deactivation
  IF v_actor_id = p_target_user_id THEN
    RAISE EXCEPTION 'SELF_ADMIN_MODIFICATION_FORBIDDEN: Administrators cannot modify their own role or active status.'
      USING ERRCODE = '42501';
  END IF;

  -- 4. Target user must already exist in auth.users
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_target_user_id) THEN
    RAISE EXCEPTION 'TARGET_USER_NOT_FOUND: Target account does not exist in auth.users.'
      USING ERRCODE = 'P0002';
  END IF;

  -- 5. Acquire deterministic transaction-scoped advisory lock BEFORE reading/counting
  PERFORM pg_catalog.pg_advisory_xact_lock(7421001, 1);

  -- 6. Read current target admin record under lock
  SELECT *
  INTO v_existing
  FROM public.admin_users au
  WHERE au.user_id = p_target_user_id;

  v_has_existing := FOUND;

  -- 7. Protect last active super_admin under serialized advisory lock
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

  -- 8. Determine audit action & deactivated_at consistency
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

  -- 9. Upsert target admin_users row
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
  ON CONFLICT (user_id) DO UPDATE
    SET role = EXCLUDED.role,
        is_active = EXCLUDED.is_active,
        deactivated_at = EXCLUDED.deactivated_at,
        updated_at = pg_catalog.now();

  -- 10. Write atomic audit record in the same transaction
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

-- ----------------------------------------------------------------------------
-- 5. Enable RLS, Revoke Defaults, Grant Minimal SELECT, Create Policies
-- ----------------------------------------------------------------------------

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_role_permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT ON TABLE public.admin_role_permissions TO authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

DROP POLICY IF EXISTS admin_users_select_own ON public.admin_users;
CREATE POLICY admin_users_select_own
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) AND is_active = true);

DROP POLICY IF EXISTS admin_users_select_managers ON public.admin_users;
CREATE POLICY admin_users_select_managers
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (private.current_user_has_admin_permission('admins.read'));

DROP POLICY IF EXISTS admin_role_permissions_select_active_admin ON public.admin_role_permissions;
CREATE POLICY admin_role_permissions_select_active_admin
  ON public.admin_role_permissions
  FOR SELECT
  TO authenticated
  USING (private.current_user_is_active_admin());

DROP POLICY IF EXISTS admin_audit_logs_select_authorized ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_select_authorized
  ON public.admin_audit_logs
  FOR SELECT
  TO authenticated
  USING (private.current_user_has_admin_permission('audit_logs.read'));
