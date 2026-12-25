-- BIDAL Task 11 — Migration 11: User Blocking, Bidirectional RLS Enforcement, and Report Anti-Spam
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

-- 1. Private schema for internal RLS helper (not exposed by PostgREST)
CREATE SCHEMA IF NOT EXISTS private;

-- 2. user_blocks table
CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_no_self_block CHECK (blocker_id <> blocked_id)
);

CREATE INDEX idx_user_blocks_blocked_id ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;

CREATE POLICY "user_blocks_select_own"
  ON public.user_blocks
  FOR SELECT
  TO authenticated
  USING (blocker_id = (SELECT auth.uid()));

CREATE POLICY "user_blocks_insert_own"
  ON public.user_blocks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    blocker_id = (SELECT auth.uid())
    AND blocker_id <> blocked_id
  );

CREATE POLICY "user_blocks_delete_own"
  ON public.user_blocks
  FOR DELETE
  TO authenticated
  USING (blocker_id = (SELECT auth.uid()));

-- 3. Private bidirectional block check helper (not exposed in public schema)
CREATE OR REPLACE FUNCTION private.is_blocked_between(user_a uuid, user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_blocks ub
    WHERE (ub.blocker_id = user_a AND ub.blocked_id = user_b)
       OR (ub.blocker_id = user_b AND ub.blocked_id = user_a)
  );
$$;

REVOKE ALL ON FUNCTION private.is_blocked_between(uuid, uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_blocked_between(uuid, uuid) TO authenticated;

-- 4. Enforce blocks at database RLS level on listings, conversations, and messages
DROP POLICY IF EXISTS "listings_select_active_or_own" ON public.listings;
CREATE POLICY "listings_select_active_or_own"
  ON public.listings
  FOR SELECT
  TO anon, authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR (
      status = 'active'
      AND (
        (SELECT auth.uid()) IS NULL
        OR NOT private.is_blocked_between((SELECT auth.uid()), owner_id)
      )
    )
  );

DROP POLICY IF EXISTS "conversations_select_participants" ON public.conversations;
CREATE POLICY "conversations_select_participants"
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) IN (buyer_id, seller_id)
    AND NOT private.is_blocked_between(buyer_id, seller_id)
  );

DROP POLICY IF EXISTS "conversations_insert_buyer" ON public.conversations;
CREATE POLICY "conversations_insert_buyer"
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    buyer_id = (SELECT auth.uid())
    AND buyer_id <> seller_id
    AND NOT private.is_blocked_between((SELECT auth.uid()), seller_id)
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.owner_id = seller_id
        AND l.status = 'active'
    )
  );

DROP POLICY IF EXISTS "messages_select_participants" ON public.messages;
CREATE POLICY "messages_select_participants"
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (SELECT auth.uid()) IN (c.buyer_id, c.seller_id)
        AND NOT private.is_blocked_between(c.buyer_id, c.seller_id)
    )
  );

DROP POLICY IF EXISTS "messages_insert_participant_sender" ON public.messages;
CREATE POLICY "messages_insert_participant_sender"
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (SELECT auth.uid()) IN (c.buyer_id, c.seller_id)
        AND NOT private.is_blocked_between(c.buyer_id, c.seller_id)
    )
  );

-- 5. Extend public.reports to support conversation reporting + anti-spam trigger
ALTER TABLE public.reports
  ADD COLUMN target_conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;

CREATE INDEX idx_reports_target_conversation_id ON public.reports (target_conversation_id);

ALTER TABLE public.reports
  DROP CONSTRAINT IF EXISTS reports_target_required_check;

ALTER TABLE public.reports
  ADD CONSTRAINT reports_target_required_check CHECK (
    target_listing_id IS NOT NULL
    OR target_user_id IS NOT NULL
    OR target_conversation_id IS NOT NULL
  );

DROP POLICY IF EXISTS "reports_insert_own" ON public.reports;
CREATE POLICY "reports_insert_own"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND status = 'open'
    AND (target_user_id IS NULL OR target_user_id <> (SELECT auth.uid()))
    AND (
      target_conversation_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.conversations c
        WHERE c.id = target_conversation_id
          AND (SELECT auth.uid()) IN (c.buyer_id, c.seller_id)
      )
    )
  );

CREATE OR REPLACE FUNCTION public.enforce_report_rate_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_duplicate_count integer;
  v_hourly_count integer;
BEGIN
  -- Prevent duplicate report on the same target within 24 hours
  SELECT count(*) INTO v_duplicate_count
  FROM public.reports r
  WHERE r.reporter_id = NEW.reporter_id
    AND r.created_at >= (pg_catalog.now() - interval '24 hours')
    AND (
      (NEW.target_listing_id IS NOT NULL AND r.target_listing_id = NEW.target_listing_id)
      OR (NEW.target_conversation_id IS NOT NULL AND r.target_conversation_id = NEW.target_conversation_id)
      OR (
        NEW.target_listing_id IS NULL
        AND NEW.target_conversation_id IS NULL
        AND NEW.target_user_id IS NOT NULL
        AND r.target_user_id = NEW.target_user_id
      )
    );

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION 'Duplicate report already submitted recently.'
      USING ERRCODE = '42501';
  END IF;

  -- Cap total reports per user at 5 per hour
  SELECT count(*) INTO v_hourly_count
  FROM public.reports r
  WHERE r.reporter_id = NEW.reporter_id
    AND r.created_at >= (pg_catalog.now() - interval '1 hour');

  IF v_hourly_count >= 5 THEN
    RAISE EXCEPTION 'Report rate limit exceeded. Please try again later.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_rate_limit ON public.reports;
CREATE TRIGGER trg_reports_rate_limit
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_report_rate_limit();
