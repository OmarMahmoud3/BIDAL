-- ============================================================================
-- BIDAL Admin Dashboard — Task 12: Admin Notifications Management
-- Migration: 20261226164000_add_admin_notifications_support.sql
--
-- Scope (100% additive — preserves mobile notifications, preferences & Edge Function):
--   1. public.admin_notification_campaigns (RLS enabled, idempotency_key UNIQUE)
--   2. public.admin_preview_notification_audience (requires notifications.send; zero PII)
--   3. public.admin_send_notification_campaign (requires notifications.send +
--      super_admin-only mass broadcast + 10/15m rate limit + idempotency +
--      audience size cap [1..5000] + atomic audit log)
--   4. public.admin_list_notification_campaigns & admin_get_notification_campaign_detail
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_notification_campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL,
  sender_id uuid NOT NULL,
  sender_role text NOT NULL,
  template_key text NULL,
  title text NOT NULL,
  body text NOT NULL,
  audience_type text NOT NULL,
  target_user_id uuid NULL,
  target_governorate text NULL,
  eligible_recipients_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_admin_notification_campaigns PRIMARY KEY (id),
  CONSTRAINT uq_admin_notification_campaigns_idempotency UNIQUE (idempotency_key),
  CONSTRAINT fk_admin_notification_campaigns_sender FOREIGN KEY (sender_id)
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_admin_notification_campaigns_target_user FOREIGN KEY (target_user_id)
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT chk_admin_notification_campaigns_role CHECK (
    sender_role IN ('super_admin', 'moderator', 'support', 'analyst')
  ),
  CONSTRAINT chk_admin_notification_campaigns_title_len CHECK (
    char_length(btrim(title)) BETWEEN 1 AND 120
  ),
  CONSTRAINT chk_admin_notification_campaigns_body_len CHECK (
    char_length(btrim(body)) BETWEEN 1 AND 240
  ),
  CONSTRAINT chk_admin_notification_campaigns_idempotency_len CHECK (
    char_length(btrim(idempotency_key)) BETWEEN 8 AND 80
  ),
  CONSTRAINT chk_admin_notification_campaigns_audience CHECK (
    (audience_type = 'single_user' AND target_user_id IS NOT NULL AND target_governorate IS NULL)
    OR (audience_type = 'governorate' AND target_governorate IS NOT NULL AND target_user_id IS NULL)
    OR (audience_type = 'all_active_users' AND target_user_id IS NULL AND target_governorate IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_admin_notification_campaigns_created
  ON public.admin_notification_campaigns (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_notification_campaigns_sender_created
  ON public.admin_notification_campaigns (sender_id, created_at DESC);

ALTER TABLE public.admin_notification_campaigns ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_notification_campaigns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_notification_campaigns TO authenticated;

DROP POLICY IF EXISTS admin_notification_campaigns_select_authorized
  ON public.admin_notification_campaigns;
CREATE POLICY admin_notification_campaigns_select_authorized
  ON public.admin_notification_campaigns
  FOR SELECT
  TO authenticated
  USING (private.current_user_has_admin_permission('notifications.send'));

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_preview_notification_audience (zero PII returned)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_preview_notification_audience(
  p_audience_type text,
  p_target_user_id uuid DEFAULT NULL,
  p_target_governorate text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gov text := NULLIF(pg_catalog.btrim(COALESCE(p_target_governorate, '')), '');
  v_eligible integer := 0;
  v_opted_out integer := 0;
  v_total_matching integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('notifications.send') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks notifications.send permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_audience_type IS NULL
     OR p_audience_type NOT IN ('single_user', 'governorate', 'all_active_users')
  THEN
    RAISE EXCEPTION 'INVALID_AUDIENCE_TYPE: Unsupported audience type.'
      USING ERRCODE = '22023';
  END IF;

  IF p_audience_type = 'single_user' AND p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_USER: Target user UUID is required for single_user.'
      USING ERRCODE = '22023';
  END IF;

  IF p_audience_type = 'governorate' AND v_gov IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_GOVERNORATE: Target governorate is required for governorate.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    pg_catalog.count(*)::integer,
    pg_catalog.count(*) FILTER (
      WHERE COALESCE(np.admin_notices_enabled, true) = true
    )::integer,
    pg_catalog.count(*) FILTER (
      WHERE COALESCE(np.admin_notices_enabled, true) = false
    )::integer
  INTO v_total_matching, v_eligible, v_opted_out
  FROM public.profiles p
  LEFT JOIN public.notification_preferences np ON np.user_id = p.id
  WHERE p.account_status = 'active'
    AND (
      (p_audience_type = 'single_user' AND p.id = p_target_user_id)
      OR (p_audience_type = 'governorate' AND p.governorate = v_gov)
      OR (p_audience_type = 'all_active_users')
    );

  RETURN pg_catalog.jsonb_build_object(
    'audience_type', p_audience_type,
    'total_matching', v_total_matching,
    'eligible_count', v_eligible,
    'opted_out_count', v_opted_out,
    'max_allowed', 5000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_preview_notification_audience(text, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_preview_notification_audience(text, uuid, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_send_notification_campaign
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_send_notification_campaign(
  p_idempotency_key text,
  p_title text,
  p_body text,
  p_audience_type text,
  p_target_user_id uuid DEFAULT NULL,
  p_target_governorate text DEFAULT NULL,
  p_template_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_key text := pg_catalog.btrim(COALESCE(p_idempotency_key, ''));
  v_title text := pg_catalog.btrim(COALESCE(p_title, ''));
  v_body text := pg_catalog.btrim(COALESCE(p_body, ''));
  v_gov text := NULLIF(pg_catalog.btrim(COALESCE(p_target_governorate, '')), '');
  v_tpl text := NULLIF(pg_catalog.btrim(COALESCE(p_template_key, '')), '');
  v_existing public.admin_notification_campaigns%ROWTYPE;
  v_recent_count integer := 0;
  v_recipient_ids uuid[];
  v_recipient_count integer := 0;
  v_campaign_id uuid;
BEGIN
  -- 1. Enforce notifications.send permission
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('notifications.send') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks notifications.send permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT au.role
  INTO v_actor_role
  FROM public.admin_users au
  WHERE au.user_id = v_actor_id
    AND au.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller is not an active administrator.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Validate inputs
  IF pg_catalog.char_length(v_key) < 8 OR pg_catalog.char_length(v_key) > 80 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY: Idempotency key must be 8..80 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_title) < 1 OR pg_catalog.char_length(v_title) > 120 THEN
    RAISE EXCEPTION 'INVALID_TITLE: Title must be 1..120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_body) < 1 OR pg_catalog.char_length(v_body) > 240 THEN
    RAISE EXCEPTION 'INVALID_BODY: Body must be 1..240 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF p_audience_type IS NULL
     OR p_audience_type NOT IN ('single_user', 'governorate', 'all_active_users')
  THEN
    RAISE EXCEPTION 'INVALID_AUDIENCE_TYPE: Unsupported audience type.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Prevent unauthorized mass broadcasts (only super_admin may broadcast to all_active_users)
  IF p_audience_type = 'all_active_users' AND v_actor_role <> 'super_admin' THEN
    RAISE EXCEPTION 'MASS_BROADCAST_FORBIDDEN: Only super_admin can broadcast to all_active_users.'
      USING ERRCODE = '42501';
  END IF;

  IF p_audience_type = 'single_user' AND p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_USER: Target user UUID is required for single_user.'
      USING ERRCODE = '22023';
  END IF;

  IF p_audience_type = 'governorate' AND v_gov IS NULL THEN
    RAISE EXCEPTION 'INVALID_TARGET_GOVERNORATE: Target governorate is required.'
      USING ERRCODE = '22023';
  END IF;

  -- 4. Deduplicate via idempotency key (prevents duplicate sends on retries/double-clicks)
  SELECT *
  INTO v_existing
  FROM public.admin_notification_campaigns c
  WHERE c.idempotency_key = v_key;

  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'campaign_id', v_existing.id,
      'deduplicated', true,
      'recipients_count', v_existing.eligible_recipients_count,
      'created_at', v_existing.created_at
    );
  END IF;

  -- 5. Server-side rate limiting: max 10 campaigns per admin per 15 minutes
  SELECT pg_catalog.count(*)::integer
  INTO v_recent_count
  FROM public.admin_notification_campaigns c
  WHERE c.sender_id = v_actor_id
    AND c.created_at >= (pg_catalog.now() - interval '15 minutes');

  IF v_recent_count >= 10 THEN
    RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED: Maximum of 10 notification campaigns per 15 minutes reached.'
      USING ERRCODE = 'P0001';
  END IF;

  -- 6. Resolve eligible active recipients respecting opt-out preferences
  SELECT COALESCE(pg_catalog.array_agg(p.id), ARRAY[]::uuid[])
  INTO v_recipient_ids
  FROM public.profiles p
  LEFT JOIN public.notification_preferences np ON np.user_id = p.id
  WHERE p.account_status = 'active'
    AND COALESCE(np.admin_notices_enabled, true) = true
    AND (
      (p_audience_type = 'single_user' AND p.id = p_target_user_id)
      OR (p_audience_type = 'governorate' AND p.governorate = v_gov)
      OR (p_audience_type = 'all_active_users')
    );

  v_recipient_count := COALESCE(pg_catalog.array_length(v_recipient_ids, 1), 0);

  IF v_recipient_count < 1 THEN
    RAISE EXCEPTION 'EMPTY_AUDIENCE: No eligible active recipients match the selected audience.'
      USING ERRCODE = '22023';
  END IF;

  IF v_recipient_count > 5000 THEN
    RAISE EXCEPTION 'AUDIENCE_LIMIT_EXCEEDED: Audience exceeds maximum allowed cap of 5000 recipients.'
      USING ERRCODE = '22023';
  END IF;

  -- 7. Record campaign
  INSERT INTO public.admin_notification_campaigns (
    idempotency_key,
    sender_id,
    sender_role,
    template_key,
    title,
    body,
    audience_type,
    target_user_id,
    target_governorate,
    eligible_recipients_count
  )
  VALUES (
    v_key,
    v_actor_id,
    v_actor_role,
    v_tpl,
    v_title,
    v_body,
    p_audience_type,
    CASE WHEN p_audience_type = 'single_user' THEN p_target_user_id ELSE NULL END,
    CASE WHEN p_audience_type = 'governorate' THEN v_gov ELSE NULL END,
    v_recipient_count
  )
  RETURNING id INTO v_campaign_id;

  -- 8. Queue in-app notifications in public.notifications (type = 'admin_notice')
  INSERT INTO public.notifications (
    recipient_id,
    type,
    title,
    body,
    data,
    source_entity_id,
    push_status
  )
  SELECT
    rid,
    'admin_notice',
    v_title,
    v_body,
    pg_catalog.jsonb_build_object(
      'campaign_id', v_campaign_id,
      'audience_type', p_audience_type,
      'template_key', v_tpl
    ),
    v_campaign_id,
    'pending'
  FROM pg_catalog.unnest(v_recipient_ids) AS rid;

  -- 9. Atomic audit trail
  PERFORM private.write_admin_audit_log(
    'notification.admin_notice',
    'notification_campaign',
    v_campaign_id,
    v_title,
    pg_catalog.jsonb_build_object(
      'audience_type', p_audience_type,
      'target_user_id', CASE WHEN p_audience_type = 'single_user' THEN p_target_user_id ELSE NULL END,
      'target_governorate', CASE WHEN p_audience_type = 'governorate' THEN v_gov ELSE NULL END,
      'recipients_count', v_recipient_count,
      'template_key', v_tpl
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'campaign_id', v_campaign_id,
    'deduplicated', false,
    'recipients_count', v_recipient_count,
    'created_at', pg_catalog.now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_send_notification_campaign(text, text, text, text, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_send_notification_campaign(text, text, text, text, uuid, text, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RPCs: Campaign History & Delivery Detail (requires notifications.send)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_notification_campaigns(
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
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('notifications.send') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks notifications.send permission.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.admin_notification_campaigns;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'title', row_data.title,
        'template_key', row_data.template_key,
        'audience_type', row_data.audience_type,
        'target_governorate', row_data.target_governorate,
        'target_user_id', row_data.target_user_id,
        'sender_role', row_data.sender_role,
        'eligible_recipients_count', row_data.eligible_recipients_count,
        'pending_count', row_data.pending_count,
        'sent_count', row_data.sent_count,
        'skipped_count', row_data.skipped_count,
        'failed_count', row_data.failed_count,
        'read_count', row_data.read_count,
        'created_at', row_data.created_at
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      c.id,
      c.title,
      c.template_key,
      c.audience_type,
      c.target_governorate,
      c.target_user_id,
      c.sender_role,
      c.eligible_recipients_count,
      (SELECT pg_catalog.count(*)::integer FROM public.notifications n WHERE n.source_entity_id = c.id AND n.push_status = 'pending') AS pending_count,
      (SELECT pg_catalog.count(*)::integer FROM public.notifications n WHERE n.source_entity_id = c.id AND n.push_status = 'sent') AS sent_count,
      (SELECT pg_catalog.count(*)::integer FROM public.notifications n WHERE n.source_entity_id = c.id AND n.push_status = 'skipped') AS skipped_count,
      (SELECT pg_catalog.count(*)::integer FROM public.notifications n WHERE n.source_entity_id = c.id AND n.push_status = 'failed') AS failed_count,
      (SELECT pg_catalog.count(*)::integer FROM public.notifications n WHERE n.source_entity_id = c.id AND n.is_read = true) AS read_count,
      c.created_at
    FROM public.admin_notification_campaigns c
    ORDER BY c.created_at DESC, c.id ASC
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

REVOKE ALL ON FUNCTION public.admin_list_notification_campaigns(integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_notification_campaigns(integer, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_notification_campaign_detail(p_campaign_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_campaign public.admin_notification_campaigns%ROWTYPE;
  v_stats jsonb;
  v_errors jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('notifications.send') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks notifications.send permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_campaign_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_ID: Campaign UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.admin_notification_campaigns c
  WHERE c.id = p_campaign_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'total', pg_catalog.count(*)::integer,
    'pending', pg_catalog.count(*) FILTER (WHERE n.push_status = 'pending')::integer,
    'sent', pg_catalog.count(*) FILTER (WHERE n.push_status = 'sent')::integer,
    'skipped', pg_catalog.count(*) FILTER (WHERE n.push_status = 'skipped')::integer,
    'failed', pg_catalog.count(*) FILTER (WHERE n.push_status = 'failed')::integer,
    'read', pg_catalog.count(*) FILTER (WHERE n.is_read = true)::integer
  )
  INTO v_stats
  FROM public.notifications n
  WHERE n.source_entity_id = p_campaign_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('error_code', e.push_error, 'count', e.cnt)
      ORDER BY e.cnt DESC
    ),
    '[]'::jsonb
  )
  INTO v_errors
  FROM (
    SELECT n.push_error, pg_catalog.count(*)::integer AS cnt
    FROM public.notifications n
    WHERE n.source_entity_id = p_campaign_id
      AND n.push_error IS NOT NULL
    GROUP BY n.push_error
  ) e;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_campaign.id,
    'title', v_campaign.title,
    'body', v_campaign.body,
    'template_key', v_campaign.template_key,
    'audience_type', v_campaign.audience_type,
    'target_user_id', v_campaign.target_user_id,
    'target_governorate', v_campaign.target_governorate,
    'sender_role', v_campaign.sender_role,
    'eligible_recipients_count', v_campaign.eligible_recipients_count,
    'created_at', v_campaign.created_at,
    'delivery', v_stats,
    'error_breakdown', v_errors
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_notification_campaign_detail(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_notification_campaign_detail(uuid)
  TO authenticated;
