-- ============================================================================
-- BIDAL Push Notifications — Phase 3A TIER 1 ROLLBACK (SAFE / NON-DESTRUCTIVE)
-- File: supabase/rollback/push_notifications_phase_3a_tier1.sql
--
-- Guarantees:
--   - Zero operational data loss (keeps notifications, tickets, challenges, tokens).
--   - Preserves uq_push_tokens_active_token (single active owner invariant).
--   - Preserves uq_push_tickets_expo_ticket_id & uq_push_tickets_claim_token_device.
--   - Preserves 13-column public.enforce_notification_update_rules() so clients
--     CANNOT tamper with dispatch_attempts, last_dispatch_attempt_at, or claim_token.
--   - Does NOT silently reactivate deactivated push tokens.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.service_finalize_notification_dispatch(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.service_claim_notification_for_dispatch(uuid);
DROP FUNCTION IF EXISTS public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text);
DROP FUNCTION IF EXISTS public.service_create_push_ownership_challenge(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.service_register_device_installation(uuid, text, text);
DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, uuid, text);

DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;

-- Intentionally preserved for zero security regression:
--   1. public.uq_push_tokens_active_token
--   2. public.uq_push_tickets_expo_ticket_id & public.uq_push_tickets_claim_token_device
--   3. public.enforce_notification_update_rules() (13-column guard)
--   4. All existing tables & rows (device_installations, challenges, tickets, notifications)

COMMIT;
