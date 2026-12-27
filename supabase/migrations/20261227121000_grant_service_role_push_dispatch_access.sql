-- ============================================================================
-- BIDAL Push Notifications — Phase 3B Service Role Least-Privilege Grants
-- Migration: 20261227121000_grant_service_role_push_dispatch_access.sql
--
-- Grants minimal service_role access required by server-side Edge Functions
-- (`dispatch-push-webhook`, `poll-push-receipts`) without altering any
-- `anon`, `authenticated`, or RLS boundaries.
-- ============================================================================

GRANT SELECT, UPDATE ON TABLE public.push_tokens TO service_role;
GRANT SELECT ON TABLE public.notification_preferences TO service_role;
GRANT SELECT ON TABLE public.notifications TO service_role;
