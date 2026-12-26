-- BIDAL F-04: Restrict public.listings SELECT access to authenticated users only
-- Removes anon SELECT privilege and scopes `listings_select_active_or_own` to `TO authenticated`,
-- preserving owner read, active listing read, and bidirectional block enforcement.
-- Does NOT modify INSERT/UPDATE/DELETE policies, `private.is_blocked_between()`, or `public.rls_auto_enable()`.

REVOKE SELECT ON TABLE public.listings FROM PUBLIC, anon;

DROP POLICY IF EXISTS listings_select_active_or_own ON public.listings;
CREATE POLICY listings_select_active_or_own
  ON public.listings
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (
      status = 'active'
      AND NOT private.is_blocked_between((SELECT auth.uid()), owner_id)
    )
  );
