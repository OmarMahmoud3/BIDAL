-- BIDAL Task 8 — Migration 9: Search, Filter, and Sort Indexes on public.listings
-- Supports efficient PostgreSQL filtering by price, condition, governorate/area,
-- subject, grade_level, and sorting by newest or price ascending/descending.
-- Does NOT modify public.rls_auto_enable() or ensure_rls.

CREATE INDEX IF NOT EXISTS idx_listings_active_price_asc
  ON public.listings (price_egp ASC NULLS LAST, created_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_listings_active_price_desc
  ON public.listings (price_egp DESC NULLS LAST, created_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_listings_active_condition
  ON public.listings (item_condition, created_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_listings_active_gov_city
  ON public.listings (governorate, city, created_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_listings_active_grade_subject
  ON public.listings (grade_level, subject)
  WHERE status = 'active';
