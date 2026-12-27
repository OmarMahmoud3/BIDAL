-- ============================================================================
-- BIDAL Push Notifications — Phase 3A TIER 2 ROLLBACK (DESTRUCTIVE)
-- File: supabase/rollback/push_notifications_phase_3a_tier2.sql
--
-- WARNING: IRREVERSIBLE DATA/SCHEMA PURGE.
--   - NEVER execute automatically.
--   - Requires EXPLICIT INDEPENDENT OPERATOR APPROVAL and prior archival of
--     push_delivery_tickets and push_token_ownership_challenges.
--   - Dropping uq_push_tokens_active_token removes DB-level single-owner enforcement.
-- ============================================================================

BEGIN;

-- 1. Drop Phase 3A RPCs (idempotent if Tier 1 already ran)
DROP FUNCTION IF EXISTS public.service_finalize_notification_dispatch(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.service_claim_notification_for_dispatch(uuid);
DROP FUNCTION IF EXISTS public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text);
DROP FUNCTION IF EXISTS public.service_create_push_ownership_challenge(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.service_register_device_installation(uuid, text, text);
DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, uuid, text);

-- 2. Reset any in-flight 'processing' rows back to 'pending' before restoring 4-state check
UPDATE public.notifications
SET push_status = 'pending'
WHERE push_status = 'processing';

DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_push_status_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_push_status_check
  CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed'));

-- 3. Drop Phase 3A columns on public.notifications & restore original 10-column trigger in same TX
ALTER TABLE public.notifications
  DROP COLUMN IF EXISTS claim_token,
  DROP COLUMN IF EXISTS last_dispatch_attempt_at,
  DROP COLUMN IF EXISTS dispatch_attempts;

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

-- 4. Drop Phase 3A tables (also drops dependent partial unique indexes) & push_tokens additions
DROP TABLE IF EXISTS public.push_delivery_tickets;
DROP TABLE IF EXISTS public.push_token_ownership_challenges;

DROP INDEX IF EXISTS public.idx_push_tokens_installation;
DROP INDEX IF EXISTS public.uq_push_tokens_active_token;

ALTER TABLE public.push_tokens
  DROP CONSTRAINT IF EXISTS fk_push_tokens_installation,
  DROP COLUMN IF EXISTS installation_id;

DROP TABLE IF EXISTS public.device_installations;

COMMIT;
