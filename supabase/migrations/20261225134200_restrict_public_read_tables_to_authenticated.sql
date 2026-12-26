-- BIDAL QA-01: Restrict SELECT access on public.profiles, public.listing_images,
-- public.seller_ratings, and public.seller_rating_summaries to authenticated users only.
-- Preserves all INSERT/UPDATE/DELETE policies, View security_invoker definition,
-- private.is_blocked_between(), and public.rls_auto_enable().

REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.listing_images FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_ratings FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_rating_summaries FROM PUBLIC, anon;

DROP POLICY IF EXISTS profiles_select_public ON public.profiles;
CREATE POLICY profiles_select_public
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS listing_images_select_visible ON public.listing_images;
CREATE POLICY listing_images_select_visible
  ON public.listing_images
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.status = 'active'
    )
  );

DROP POLICY IF EXISTS seller_ratings_select_public ON public.seller_ratings;
CREATE POLICY seller_ratings_select_public
  ON public.seller_ratings
  FOR SELECT
  TO authenticated
  USING (true);
