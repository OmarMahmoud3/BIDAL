-- BIDAL Task 2 — Migration 2: Row Level Security (RLS) & Policies
-- Enforces server-side authorization via (SELECT auth.uid()); never trusts client-supplied user IDs.

-- Explicitly enable RLS on every exposed table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- 1. public.profiles
-- =============================================================================
CREATE POLICY "profiles_select_public"
  ON public.profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- =============================================================================
-- 2. public.categories
-- =============================================================================
CREATE POLICY "categories_select_active"
  ON public.categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- =============================================================================
-- 3. public.listings
-- =============================================================================
CREATE POLICY "listings_select_active_or_own"
  ON public.listings
  FOR SELECT
  TO anon, authenticated
  USING (
    status = 'active'
    OR owner_id = (SELECT auth.uid())
  );

CREATE POLICY "listings_insert_own"
  ON public.listings
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY "listings_update_own"
  ON public.listings
  FOR UPDATE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (owner_id = (SELECT auth.uid()));

CREATE POLICY "listings_delete_own"
  ON public.listings
  FOR DELETE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()));

-- =============================================================================
-- 4. public.listing_images
-- =============================================================================
CREATE POLICY "listing_images_select_visible"
  ON public.listing_images
  FOR SELECT
  TO anon, authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.status = 'active'
    )
  );

CREATE POLICY "listing_images_insert_own_listing"
  ON public.listing_images
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "listing_images_update_own"
  ON public.listing_images
  FOR UPDATE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()))
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.owner_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "listing_images_delete_own"
  ON public.listing_images
  FOR DELETE
  TO authenticated
  USING (owner_id = (SELECT auth.uid()));

-- =============================================================================
-- 5. public.favorites
-- =============================================================================
CREATE POLICY "favorites_select_own"
  ON public.favorites
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "favorites_insert_own"
  ON public.favorites
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.status = 'active'
    )
  );

CREATE POLICY "favorites_delete_own"
  ON public.favorites
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- =============================================================================
-- 6. public.conversations
-- =============================================================================
CREATE POLICY "conversations_select_participants"
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) IN (buyer_id, seller_id));

CREATE POLICY "conversations_insert_buyer"
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    buyer_id = (SELECT auth.uid())
    AND buyer_id <> seller_id
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_id
        AND l.owner_id = seller_id
        AND l.status = 'active'
    )
  );

CREATE POLICY "conversations_update_participants"
  ON public.conversations
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) IN (buyer_id, seller_id))
  WITH CHECK ((SELECT auth.uid()) IN (buyer_id, seller_id));

-- =============================================================================
-- 7. public.messages
-- =============================================================================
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
    )
  );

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
    )
  );

CREATE POLICY "messages_update_recipient_read"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (
    sender_id <> (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (SELECT auth.uid()) IN (c.buyer_id, c.seller_id)
    )
  )
  WITH CHECK (
    sender_id <> (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (SELECT auth.uid()) IN (c.buyer_id, c.seller_id)
    )
  );

-- =============================================================================
-- 8. public.reports
-- =============================================================================
CREATE POLICY "reports_select_own"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (reporter_id = (SELECT auth.uid()));

CREATE POLICY "reports_insert_own"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND status = 'open'
  );
