-- ============================================================================
-- BIDAL Admin Dashboard — Task 16 (QA-M03): Dynamic Notification Rate Limit
-- Migration: 20261226180000_enforce_dynamic_notification_rate_limit.sql
--
-- Scope (100% additive function update; zero RLS or table schema changes):
--   - Updates public.admin_send_notification_campaign to read
--     `notification_rate_limit_per_15m` from public.admin_settings
--     (bounded safely to [1..50], fallback 10) instead of hardcoding 10.
-- ============================================================================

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
  v_rate_limit integer := 10;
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

  -- 4. Deduplicate via idempotency key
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

  -- 5. Dynamic server-side rate limiting from admin_settings (clamped 1..50, fallback 10)
  SELECT LEAST(50, GREATEST(1, COALESCE((s.value_json #>> '{}')::integer, 10)))
  INTO v_rate_limit
  FROM public.admin_settings s
  WHERE s.key = 'notification_rate_limit_per_15m'
    AND s.value_type = 'integer';

  v_rate_limit := COALESCE(v_rate_limit, 10);

  SELECT pg_catalog.count(*)::integer
  INTO v_recent_count
  FROM public.admin_notification_campaigns c
  WHERE c.sender_id = v_actor_id
    AND c.created_at >= (pg_catalog.now() - interval '15 minutes');

  IF v_recent_count >= v_rate_limit THEN
    RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED: Maximum of % notification campaigns per 15 minutes reached.', v_rate_limit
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
