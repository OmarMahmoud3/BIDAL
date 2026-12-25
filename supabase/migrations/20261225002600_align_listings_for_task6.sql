-- BIDAL Task 6 — Migration 8: Align public.listings for Egyptian School Student Listings
-- Adds subject & grade_level, aligns transaction_type ('sale', 'exchange', 'free')
-- and condition ('new', 'like_new', 'very_good', 'good', 'acceptable'),
-- and enforces active category validation in listings_insert_own RLS.
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

ALTER TABLE public.listings
  ADD COLUMN subject text CHECK (subject IS NULL OR char_length(trim(subject)) <= 100),
  ADD COLUMN grade_level text CHECK (grade_level IS NULL OR char_length(trim(grade_level)) <= 60);

-- Migrate any existing 'gift' rows to 'free' and 'fair' rows to 'acceptable'
UPDATE public.listings SET listing_mode = 'free' WHERE listing_mode = 'gift';
UPDATE public.listings SET item_condition = 'acceptable' WHERE item_condition = 'fair';

-- Update CHECK constraints for listing_mode, item_condition, and price rules
ALTER TABLE public.listings
  DROP CONSTRAINT IF EXISTS listings_listing_mode_check,
  DROP CONSTRAINT IF EXISTS listings_item_condition_check,
  DROP CONSTRAINT IF EXISTS listings_price_mode_check;

ALTER TABLE public.listings
  ADD CONSTRAINT listings_listing_mode_check
    CHECK (listing_mode IN ('sale', 'exchange', 'free')),
  ADD CONSTRAINT listings_item_condition_check
    CHECK (item_condition IN ('new', 'like_new', 'very_good', 'good', 'acceptable')),
  ADD CONSTRAINT listings_price_mode_check CHECK (
    (listing_mode = 'sale' AND price_egp IS NOT NULL AND price_egp > 0)
    OR (listing_mode = 'free' AND (price_egp IS NULL OR price_egp = 0))
    OR (listing_mode = 'exchange' AND (price_egp IS NULL OR price_egp >= 0))
  );

-- Enforce that new listings must reference an active category in addition to owner_id = auth.uid()
DROP POLICY IF EXISTS "listings_insert_own" ON public.listings;
CREATE POLICY "listings_insert_own"
  ON public.listings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = category_id
        AND c.is_active = true
    )
  );
