-- ============================================================================
-- BIDAL Admin Dashboard — Task 14: Admin Settings, RBAC Governance & Audit RPCs
-- Migration: 20261226173000_add_admin_settings_and_governance_rpcs.sql
--
-- Scope (100% additive; preserves all existing tables, RLS, and mobile app):
--   1. public.admin_settings (RLS enabled, settings.read SELECT, zero client writes)
--   2. Additive `outcome` column on public.admin_audit_logs (append-only preserved)
--   3. Hardened RPCs:
--      - public.admin_list_admin_users()         [requires admins.read]
--      - public.admin_list_audit_logs(...)       [requires audit_logs.read]
--      - public.admin_list_settings()            [requires settings.read]
--      - public.admin_update_setting(...)        [requires settings.manage + audit log]
-- ============================================================================

-- 1. Additive outcome column on append-only public.admin_audit_logs
ALTER TABLE public.admin_audit_logs
  ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'success';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_admin_audit_logs_outcome'
      AND conrelid = 'public.admin_audit_logs'::regclass
  ) THEN
    ALTER TABLE public.admin_audit_logs
      ADD CONSTRAINT chk_admin_audit_logs_outcome
      CHECK (outcome IN ('success', 'failure', 'denied'));
  END IF;
END;
$$;

-- 2. Administrative & platform settings table
CREATE TABLE IF NOT EXISTS public.admin_settings (
  key text NOT NULL,
  value_json jsonb NOT NULL,
  value_type text NOT NULL,
  category text NOT NULL,
  label_ar text NOT NULL,
  description_ar text NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_admin_settings PRIMARY KEY (key),
  CONSTRAINT fk_admin_settings_updated_by FOREIGN KEY (updated_by)
    REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_admin_settings_type CHECK (
    value_type IN ('boolean', 'integer', 'string')
  ),
  CONSTRAINT chk_admin_settings_category CHECK (
    category IN ('platform', 'moderation', 'notifications')
  )
);

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_settings TO authenticated;

DROP POLICY IF EXISTS admin_settings_select_authorized ON public.admin_settings;
CREATE POLICY admin_settings_select_authorized
  ON public.admin_settings
  FOR SELECT
  TO authenticated
  USING (private.current_user_has_admin_permission('settings.read'));

-- Seed default operational settings (idempotent)
INSERT INTO public.admin_settings (key, value_json, value_type, category, label_ar, description_ar)
VALUES
  (
    'maintenance_mode',
    'false'::jsonb,
    'boolean',
    'platform',
    'وضع الصيانة الإداري',
    'تفعيل مؤشر الصيانة الإدارية للتنسيق مع تنبيهات الصيانة المجدولة.'
  ),
  (
    'new_registrations_enabled',
    'true'::jsonb,
    'boolean',
    'platform',
    'السماح بالتسجيلات الجديدة',
    'التحكم الإداري في سياسة قبول تسجيل الحسابات الجديدة.'
  ),
  (
    'new_listings_enabled',
    'true'::jsonb,
    'boolean',
    'moderation',
    'السماح بنشر إعلانات جديدة',
    'التحكم الإداري في سياسة نشر الإعلانات الجديدة على المنصة.'
  ),
  (
    'max_images_per_listing',
    '6'::jsonb,
    'integer',
    'moderation',
    'الحد الأقصى لصور الإعلان',
    'الحد المعتمد لعدد الصور المرفقة بكل إعلان (من 1 إلى 10).'
  ),
  (
    'notification_rate_limit_per_15m',
    '10'::jsonb,
    'integer',
    'notifications',
    'الحد الزمني لحملات الإشعارات (كل 15 دقيقة)',
    'أقصى عدد مسموح به من حملات الإشعارات الإدارية لكل مشرف خلال 15 دقيقة (من 1 إلى 50).'
  ),
  (
    'support_contact_email',
    '"support@bidal.app"'::jsonb,
    'string',
    'platform',
    'بريد الدعم الفني الرسمي',
    'عنوان البريد الإلكتروني الرسمي المرجعي للدعم الإداري.'
  )
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_list_admin_users() [requires admins.read]
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_admin_users()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_items jsonb := '[]'::jsonb;
  v_active_super_admins integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('admins.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks admins.read permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_active_super_admins
  FROM public.admin_users au
  WHERE au.role = 'super_admin' AND au.is_active = true;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'user_id', row_data.user_id,
        'full_name', row_data.full_name,
        'role', row_data.role,
        'is_active', row_data.is_active,
        'created_by', row_data.created_by,
        'created_at', row_data.created_at,
        'updated_at', row_data.updated_at,
        'deactivated_at', row_data.deactivated_at
      )
      ORDER BY row_data.is_active DESC, row_data.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      au.user_id,
      COALESCE(p.full_name, 'مشرف بدون اسم') AS full_name,
      au.role,
      au.is_active,
      au.created_by,
      au.created_at,
      au.updated_at,
      au.deactivated_at
    FROM public.admin_users au
    LEFT JOIN public.profiles p ON p.id = au.user_id
  ) row_data;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'active_super_admins', v_active_super_admins
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_admin_users()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_admin_users()
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_list_audit_logs(...) [requires audit_logs.read]
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_audit_logs(
  p_action text DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_actor_role text DEFAULT NULL,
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
  v_action text := NULLIF(pg_catalog.btrim(COALESCE(p_action, '')), '');
  v_entity text := NULLIF(pg_catalog.btrim(COALESCE(p_entity_type, '')), '');
  v_role text := NULLIF(pg_catalog.btrim(COALESCE(p_actor_role, '')), '');
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_page_size integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 20)));
  v_offset integer := (v_page - 1) * v_page_size;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('audit_logs.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks audit_logs.read permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.admin_audit_logs a
  WHERE (v_action IS NULL OR a.action = v_action)
    AND (v_entity IS NULL OR a.entity_type = v_entity)
    AND (v_role IS NULL OR a.actor_role = v_role);

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'actor_id', row_data.actor_id,
        'actor_role', row_data.actor_role,
        'action', row_data.action,
        'entity_type', row_data.entity_type,
        'entity_id', row_data.entity_id,
        'reason', row_data.reason,
        'metadata', row_data.metadata,
        'outcome', row_data.outcome,
        'created_at', row_data.created_at
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      a.id,
      a.actor_id,
      a.actor_role,
      a.action,
      a.entity_type,
      a.entity_id,
      a.reason,
      a.metadata,
      a.outcome,
      a.created_at
    FROM public.admin_audit_logs a
    WHERE (v_action IS NULL OR a.action = v_action)
      AND (v_entity IS NULL OR a.entity_type = v_entity)
      AND (v_role IS NULL OR a.actor_role = v_role)
    ORDER BY a.created_at DESC, a.id ASC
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

REVOKE ALL ON FUNCTION public.admin_list_audit_logs(text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_audit_logs(text, text, text, integer, integer)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPCs: public.admin_list_settings() & public.admin_update_setting(...)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_settings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('settings.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks settings.read permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'key', s.key,
        'value_json', s.value_json,
        'value_type', s.value_type,
        'category', s.category,
        'label_ar', s.label_ar,
        'description_ar', s.description_ar,
        'updated_by', s.updated_by,
        'updated_at', s.updated_at
      )
      ORDER BY s.category ASC, s.key ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.admin_settings s;

  RETURN v_items;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_settings()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_settings()
  TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_setting(
  p_key text,
  p_value_json jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_key text := pg_catalog.btrim(COALESCE(p_key, ''));
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_existing public.admin_settings%ROWTYPE;
  v_int_val integer;
  v_str_val text;
  v_updated public.admin_settings%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('settings.manage') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks settings.manage permission.'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.char_length(v_reason) < 3 OR pg_catalog.char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'INVALID_REASON: Setting update reason must be 3..300 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF p_value_json IS NULL THEN
    RAISE EXCEPTION 'INVALID_VALUE: Setting value cannot be null.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.admin_settings s
  WHERE s.key = v_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SETTING_NOT_FOUND: Unknown setting key.'
      USING ERRCODE = '22023';
  END IF;

  -- Strict type & domain bounds validation per setting
  IF v_existing.value_type = 'boolean' THEN
    IF pg_catalog.jsonb_typeof(p_value_json) <> 'boolean' THEN
      RAISE EXCEPTION 'INVALID_VALUE_TYPE: Expected boolean value.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF v_existing.value_type = 'integer' THEN
    IF pg_catalog.jsonb_typeof(p_value_json) <> 'number' THEN
      RAISE EXCEPTION 'INVALID_VALUE_TYPE: Expected integer value.'
        USING ERRCODE = '22023';
    END IF;
    v_int_val := (p_value_json #>> '{}')::integer;
    IF v_existing.key = 'max_images_per_listing' AND (v_int_val < 1 OR v_int_val > 10) THEN
      RAISE EXCEPTION 'INVALID_VALUE_RANGE: max_images_per_listing must be between 1 and 10.'
        USING ERRCODE = '22023';
    END IF;
    IF v_existing.key = 'notification_rate_limit_per_15m' AND (v_int_val < 1 OR v_int_val > 50) THEN
      RAISE EXCEPTION 'INVALID_VALUE_RANGE: notification_rate_limit_per_15m must be between 1 and 50.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF v_existing.value_type = 'string' THEN
    IF pg_catalog.jsonb_typeof(p_value_json) <> 'string' THEN
      RAISE EXCEPTION 'INVALID_VALUE_TYPE: Expected string value.'
        USING ERRCODE = '22023';
    END IF;
    v_str_val := pg_catalog.btrim(p_value_json #>> '{}');
    IF pg_catalog.char_length(v_str_val) < 3 OR pg_catalog.char_length(v_str_val) > 120 THEN
      RAISE EXCEPTION 'INVALID_VALUE_RANGE: String setting must be 3..120 characters.'
        USING ERRCODE = '22023';
    END IF;
    IF v_existing.key = 'support_contact_email' AND v_str_val NOT LIKE '%@%.%' THEN
      RAISE EXCEPTION 'INVALID_EMAIL: Invalid support contact email format.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.admin_settings
  SET
    value_json = p_value_json,
    updated_by = v_actor_id,
    updated_at = pg_catalog.now()
  WHERE key = v_existing.key
  RETURNING * INTO v_updated;

  PERFORM private.write_admin_audit_log(
    'setting.update',
    'admin_setting',
    NULL,
    v_reason,
    pg_catalog.jsonb_build_object(
      'key', v_existing.key,
      'old_value', v_existing.value_json,
      'new_value', p_value_json
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'key', v_updated.key,
    'value_json', v_updated.value_json,
    'value_type', v_updated.value_type,
    'category', v_updated.category,
    'label_ar', v_updated.label_ar,
    'description_ar', v_updated.description_ar,
    'updated_by', v_updated.updated_by,
    'updated_at', v_updated.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_setting(text, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_setting(text, jsonb, text)
  TO authenticated;
