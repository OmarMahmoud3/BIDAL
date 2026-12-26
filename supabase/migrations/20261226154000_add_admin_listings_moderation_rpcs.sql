-- ============================================================================
-- BIDAL Admin Dashboard — Task 9: Listings Management & Moderation RPCs
-- Migration: 20261226154000_add_admin_listings_moderation_rpcs.sql
--
-- Scope (Zero table schema changes, zero existing RLS modifications):
--   1. public.admin_list_listings (requires listings.read)
--   2. public.admin_get_listing_detail (requires listings.read)
--   3. public.admin_moderate_listing (requires listings.moderate + FOR UPDATE +
--      optimistic concurrency check + atomic audit log; NO permanent DELETE)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_list_listings (requires listings.read)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_listings(
  p_search text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_page_size integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 20)));
  v_offset integer := (v_page - 1) * v_page_size;
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_status text := NULLIF(pg_catalog.btrim(COALESCE(p_status, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('listings.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks listings.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL
     AND v_status NOT IN ('draft', 'active', 'paused', 'reserved', 'sold', 'completed', 'archived', 'rejected')
  THEN
    RAISE EXCEPTION 'INVALID_LISTING_STATUS: Unsupported listing status filter.'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.listings l
  WHERE (p_category_id IS NULL OR l.category_id = p_category_id)
    AND (v_status IS NULL OR l.status = v_status)
    AND (
      v_search IS NULL
      OR l.title ILIKE '%' || v_search || '%'
      OR l.description ILIKE '%' || v_search || '%'
      OR COALESCE(l.subject, '') ILIKE '%' || v_search || '%'
      OR l.id::text = v_search
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'title', row_data.title,
        'category_id', row_data.category_id,
        'category_name_ar', row_data.category_name_ar,
        'listing_mode', row_data.listing_mode,
        'price_egp', row_data.price_egp,
        'currency', row_data.currency,
        'item_condition', row_data.item_condition,
        'governorate', row_data.governorate,
        'city', row_data.city,
        'status', row_data.status,
        'created_at', row_data.created_at,
        'updated_at', row_data.updated_at,
        'primary_image_path', row_data.primary_image_path,
        'seller', pg_catalog.jsonb_build_object(
          'id', row_data.owner_id,
          'full_name', row_data.seller_name,
          'governorate', row_data.seller_gov,
          'account_status', row_data.seller_account_status
        ),
        'reports_count', row_data.reports_count
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      l.id,
      l.title,
      l.category_id,
      COALESCE(c.name_ar, 'غير مصنف') AS category_name_ar,
      l.listing_mode,
      l.price_egp,
      l.currency,
      l.item_condition,
      l.governorate,
      l.city,
      l.status,
      l.created_at,
      l.updated_at,
      l.owner_id,
      COALESCE(p.full_name, 'مستخدم') AS seller_name,
      p.governorate AS seller_gov,
      COALESCE(p.account_status, 'active') AS seller_account_status,
      (
        SELECT li.storage_path
        FROM public.listing_images li
        WHERE li.listing_id = l.id
        ORDER BY li.position ASC
        LIMIT 1
      ) AS primary_image_path,
      (
        SELECT pg_catalog.count(*)::integer
        FROM public.reports r
        WHERE r.target_listing_id = l.id
      ) AS reports_count
    FROM public.listings l
    LEFT JOIN public.categories c ON c.id = l.category_id
    LEFT JOIN public.profiles p ON p.id = l.owner_id
    WHERE (p_category_id IS NULL OR l.category_id = p_category_id)
      AND (v_status IS NULL OR l.status = v_status)
      AND (
        v_search IS NULL
        OR l.title ILIKE '%' || v_search || '%'
        OR l.description ILIKE '%' || v_search || '%'
        OR COALESCE(l.subject, '') ILIKE '%' || v_search || '%'
        OR l.id::text = v_search
      )
    ORDER BY l.created_at DESC, l.id ASC
    LIMIT v_page_size
    OFFSET v_offset
  ) row_data;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_listings(text, uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_listings(text, uuid, text, integer, integer)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_get_listing_detail (requires listings.read)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_get_listing_detail(p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_listing public.listings%ROWTYPE;
  v_category_name text;
  v_seller jsonb;
  v_images jsonb;
  v_history jsonb;
  v_reports_count integer := 0;
  v_transactions_count integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('listings.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks listings.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_listing_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_LISTING_ID: Listing UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_listing
  FROM public.listings l
  WHERE l.id = p_listing_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(c.name_ar, 'غير مصنف')
  INTO v_category_name
  FROM public.categories c
  WHERE c.id = v_listing.category_id;

  SELECT pg_catalog.jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'governorate', p.governorate,
    'city', p.city,
    'account_status', p.account_status,
    'created_at', p.created_at
  )
  INTO v_seller
  FROM public.profiles p
  WHERE p.id = v_listing.owner_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', li.id,
        'storage_path', li.storage_path,
        'position', li.position,
        'created_at', li.created_at
      )
      ORDER BY li.position ASC
    ),
    '[]'::jsonb
  )
  INTO v_images
  FROM public.listing_images li
  WHERE li.listing_id = p_listing_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', h.id,
        'action', h.action,
        'actor_role', h.actor_role,
        'reason', h.reason,
        'previous_status', h.metadata->>'previous_status',
        'new_status', h.metadata->>'new_status',
        'created_at', h.created_at
      )
      ORDER BY h.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_history
  FROM (
    SELECT id, action, actor_role, reason, metadata, created_at
    FROM public.admin_audit_logs
    WHERE entity_type = 'listing'
      AND entity_id = p_listing_id
    ORDER BY created_at DESC
    LIMIT 20
  ) h;

  SELECT pg_catalog.count(*)::integer INTO v_reports_count
  FROM public.reports r WHERE r.target_listing_id = p_listing_id;

  SELECT pg_catalog.count(*)::integer INTO v_transactions_count
  FROM public.transactions t WHERE t.listing_id = p_listing_id;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_listing.id,
    'title', v_listing.title,
    'description', v_listing.description,
    'category_id', v_listing.category_id,
    'category_name_ar', COALESCE(v_category_name, 'غير مصنف'),
    'listing_mode', v_listing.listing_mode,
    'price_egp', v_listing.price_egp,
    'currency', v_listing.currency,
    'exchange_preferences', v_listing.exchange_preferences,
    'item_condition', v_listing.item_condition,
    'subject', v_listing.subject,
    'grade_level', v_listing.grade_level,
    'governorate', v_listing.governorate,
    'city', v_listing.city,
    'status', v_listing.status,
    'created_at', v_listing.created_at,
    'updated_at', v_listing.updated_at,
    'reports_count', v_reports_count,
    'transactions_count', v_transactions_count,
    'seller', v_seller,
    'images', v_images,
    'moderation_history', v_history
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_listing_detail(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_listing_detail(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_moderate_listing (requires listings.moderate + audit)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_moderate_listing(
  p_listing_id uuid,
  p_new_status text,
  p_reason text,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  listing_id uuid,
  status text,
  updated_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_clean_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_existing public.listings%ROWTYPE;
  v_action text;
BEGIN
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('listings.moderate') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks listings.moderate permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_listing_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_LISTING_ID: Listing UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN ('rejected', 'archived', 'active') THEN
    RAISE EXCEPTION 'INVALID_MODERATION_STATUS: Moderation status must be rejected, archived, or active.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.char_length(v_clean_reason) < 3 OR pg_catalog.char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REASON: Reason must be between 3 and 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  -- Lock listing row to serialize concurrent moderation edits
  SELECT *
  INTO v_existing
  FROM public.listings l
  WHERE l.id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LISTING_NOT_FOUND: Listing does not exist.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Optimistic concurrency check when caller supplies the last observed updated_at
  IF p_expected_updated_at IS NOT NULL
     AND pg_catalog.date_trunc('milliseconds', v_existing.updated_at)
         IS DISTINCT FROM pg_catalog.date_trunc('milliseconds', p_expected_updated_at)
  THEN
    RAISE EXCEPTION 'CONCURRENT_MODIFICATION: Listing was modified by another operation. Please refresh and retry.'
      USING ERRCODE = '40001';
  END IF;

  -- Prevent reactivating already sold or completed listings
  IF v_existing.status IN ('sold', 'completed') AND p_new_status = 'active' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Sold or completed listings cannot be restored to active.'
      USING ERRCODE = '22023';
  END IF;

  IF p_new_status = 'rejected' THEN
    v_action := 'listing.reject';
  ELSIF p_new_status = 'archived' THEN
    v_action := 'listing.archive';
  ELSE
    v_action := 'listing.restore';
  END IF;

  UPDATE public.listings l
  SET status = p_new_status,
      updated_at = pg_catalog.now()
  WHERE l.id = p_listing_id;

  PERFORM private.write_admin_audit_log(
    v_action,
    'listing',
    p_listing_id,
    v_clean_reason,
    pg_catalog.jsonb_build_object(
      'previous_status', v_existing.status,
      'new_status', p_new_status
    )
  );

  RETURN QUERY
  SELECT l.id, l.status, l.updated_at
  FROM public.listings l
  WHERE l.id = p_listing_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_listing(uuid, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_moderate_listing(uuid, text, text, timestamptz)
  TO authenticated;
