-- BIDAL Task 2 — Migration 4: Least-Privilege Schema & Table Grants
-- Grants only the minimum required table privileges to anon and authenticated;
-- row-level access is strictly enforced by RLS policies from Migration 2.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Public read-only marketplace browsing for anon (no writes, no private tables)
GRANT SELECT ON
  public.profiles,
  public.categories,
  public.listings,
  public.listing_images
TO anon;

-- Scoped privileges for authenticated users (matching RLS policies)
GRANT SELECT ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listing_images TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.favorites TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.messages TO authenticated;
GRANT SELECT, INSERT ON public.reports TO authenticated;
