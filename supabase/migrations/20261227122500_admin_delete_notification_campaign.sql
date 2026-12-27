-- ============================================================================
-- BIDAL Admin Dashboard — Delete / Retract Notification Campaign RPC
-- Migration: 20261227122500_admin_delete_notification_campaign.sql
--
-- Allows authorized administrators (notifications.send; super_admin required
-- for all_active_users broadcasts) to retract a published notification campaign
-- from users' in-app notifications (`public.notifications`), remove the campaign
-- row, and record an immutable entry in `public.admin_audit_logs`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_delete_notification_campaign(
  p_campaign_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor_role text;
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_campaign public.admin_notification_campaigns%ROWTYPE;
  v_deleted_notifications integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT private.current_user_has_admin_permission('notifications.send') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks notifications.send permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_campaign_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN_ID: Campaign UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_reason) < 5 OR pg_catalog.char_length(v_reason) > 300 THEN
    RAISE EXCEPTION 'INVALID_REASON: Deletion reason must be between 5 and 300 characters.'
      USING ERRCODE = '22023';
  END IF;

  SELECT au.role
  INTO v_actor_role
  FROM public.admin_users au
  WHERE au.user_id = v_uid
    AND au.is_active = true
  LIMIT 1;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Active admin record not found.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.admin_notification_campaigns c
  WHERE c.id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CAMPAIGN_NOT_FOUND: Notification campaign does not exist.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_campaign.audience_type = 'all_active_users' AND v_actor_role <> 'super_admin' THEN
    RAISE EXCEPTION 'MASS_BROADCAST_FORBIDDEN: Only super_admin may delete all_active_users campaigns.'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.notifications n
  WHERE n.source_entity_id = p_campaign_id
    AND n.type = 'admin_notice';

  GET DIAGNOSTICS v_deleted_notifications = ROW_COUNT;

  DELETE FROM public.admin_notification_campaigns c
  WHERE c.id = p_campaign_id;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    reason,
    outcome,
    metadata
  )
  VALUES (
    v_uid,
    v_actor_role,
    'notifications.campaign_deleted',
    'notification_campaign',
    p_campaign_id,
    v_reason,
    'success',
    pg_catalog.jsonb_build_object(
      'title', v_campaign.title,
      'audience_type', v_campaign.audience_type,
      'target_governorate', v_campaign.target_governorate,
      'eligible_recipients_count', v_campaign.eligible_recipients_count,
      'deleted_notifications_count', v_deleted_notifications
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'campaign_id', p_campaign_id,
    'deleted_notifications_count', v_deleted_notifications,
    'deleted_at', pg_catalog.now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_notification_campaign(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_notification_campaign(uuid, text)
  TO authenticated;
