-- BIDAL Task 12 — Migration 12: Listing Management Statuses, Transition Rules, and Owner Immutability
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_status_check;

ALTER TABLE public.listings
  ADD CONSTRAINT listings_status_check
    CHECK (status IN ('draft', 'active', 'paused', 'reserved', 'sold', 'completed', 'archived', 'rejected'));

-- Enforce immutable owner_id and strict listing status transitions at DB level
CREATE OR REPLACE FUNCTION public.enforce_listing_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- 1. Never allow changing owner_id
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Cannot change listing owner_id'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Enforce status transition rules for regular authenticated users
  --    (postgres / service_role moderation operations are unaffected)
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.status = 'rejected' AND OLD.status <> 'rejected' THEN
      RAISE EXCEPTION 'Only administrators can reject listings'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.status = 'rejected' AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'Rejected listings cannot be reactivated by the owner'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.status IN ('sold', 'completed') AND NEW.status = 'active' THEN
      RAISE EXCEPTION 'Sold or completed listings cannot be reactivated'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_listings_enforce_update_rules ON public.listings;
CREATE TRIGGER trg_listings_enforce_update_rules
  BEFORE UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_listing_update_rules();

-- Ensure updated listings also reference an active category
DROP POLICY IF EXISTS "listings_update_own" ON public.listings;
CREATE POLICY "listings_update_own"
  ON public.listings
  FOR UPDATE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = category_id
        AND c.is_active = true
    )
  );
