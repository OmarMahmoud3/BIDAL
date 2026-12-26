-- ============================================================================
-- BIDAL Admin Dashboard — Task 11: Read-Only Transactions & Seller Ratings RPCs
-- Migration: 20261226162000_add_admin_transactions_ratings_rpcs.sql
--
-- Scope (100% read-only; zero table schema or existing RLS changes):
--   1. public.admin_list_transactions (requires transactions.read)
--   2. public.admin_get_transaction_detail (requires transactions.read)
--   3. public.admin_list_seller_ratings (requires ratings.read)
--
-- Note: BIDAL does not process payments, refunds, or deliveries in MVP.
--       Only verified statuses (`pending_buyer_confirmation`, `completed`, `cancelled`)
--       and types (`sale`, `exchange`, `free`) are used.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_list_transactions (requires transactions.read)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_transactions(
  p_status text DEFAULT NULL,
  p_type text DEFAULT NULL,
  p_search text DEFAULT NULL,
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
  v_status text := NULLIF(pg_catalog.btrim(COALESCE(p_status, '')), '');
  v_type text := NULLIF(pg_catalog.btrim(COALESCE(p_type, '')), '');
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('transactions.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks transactions.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL
     AND v_status NOT IN ('pending_buyer_confirmation', 'completed', 'cancelled')
  THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_STATUS: Unsupported transaction status filter.'
      USING ERRCODE = '22023';
  END IF;

  IF v_type IS NOT NULL AND v_type NOT IN ('sale', 'exchange', 'free') THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_TYPE: Unsupported transaction type filter.'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.transactions t
  LEFT JOIN public.listings l ON l.id = t.listing_id
  LEFT JOIN public.profiles s ON s.id = t.seller_id
  LEFT JOIN public.profiles b ON b.id = t.buyer_id
  WHERE (v_status IS NULL OR t.status = v_status)
    AND (v_type IS NULL OR t.transaction_type = v_type)
    AND (
      v_search IS NULL
      OR t.id::text = v_search
      OR COALESCE(l.title, '') ILIKE '%' || v_search || '%'
      OR COALESCE(s.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(b.full_name, '') ILIKE '%' || v_search || '%'
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'status', row_data.status,
        'transaction_type', row_data.transaction_type,
        'listing_id', row_data.listing_id,
        'listing_title', row_data.listing_title,
        'listing_status', row_data.listing_status,
        'seller_id', row_data.seller_id,
        'seller_name', row_data.seller_name,
        'buyer_id', row_data.buyer_id,
        'buyer_name', row_data.buyer_name,
        'has_rating', row_data.has_rating,
        'rating_value', row_data.rating_value,
        'seller_confirmed_at', row_data.seller_confirmed_at,
        'completed_at', row_data.completed_at,
        'cancelled_at', row_data.cancelled_at,
        'created_at', row_data.created_at
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      t.id,
      t.status,
      t.transaction_type,
      t.listing_id,
      l.title AS listing_title,
      l.status AS listing_status,
      t.seller_id,
      s.full_name AS seller_name,
      t.buyer_id,
      b.full_name AS buyer_name,
      (sr.id IS NOT NULL) AS has_rating,
      sr.rating AS rating_value,
      t.seller_confirmed_at,
      t.completed_at,
      t.cancelled_at,
      t.created_at
    FROM public.transactions t
    LEFT JOIN public.listings l ON l.id = t.listing_id
    LEFT JOIN public.profiles s ON s.id = t.seller_id
    LEFT JOIN public.profiles b ON b.id = t.buyer_id
    LEFT JOIN public.seller_ratings sr ON sr.transaction_id = t.id
    WHERE (v_status IS NULL OR t.status = v_status)
      AND (v_type IS NULL OR t.transaction_type = v_type)
      AND (
        v_search IS NULL
        OR t.id::text = v_search
        OR COALESCE(l.title, '') ILIKE '%' || v_search || '%'
        OR COALESCE(s.full_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(b.full_name, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY t.created_at DESC, t.id ASC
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

REVOKE ALL ON FUNCTION public.admin_list_transactions(text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_transactions(text, text, text, integer, integer)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_get_transaction_detail (requires transactions.read)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_get_transaction_detail(p_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tx public.transactions%ROWTYPE;
  v_listing jsonb := NULL;
  v_seller jsonb := NULL;
  v_buyer jsonb := NULL;
  v_rating jsonb := NULL;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('transactions.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks transactions.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_transaction_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_TRANSACTION_ID: Transaction UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_tx
  FROM public.transactions t
  WHERE t.id = p_transaction_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'status', l.status,
    'listing_mode', l.listing_mode,
    'price_egp', l.price_egp,
    'governorate', l.governorate
  )
  INTO v_listing
  FROM public.listings l
  WHERE l.id = v_tx.listing_id;

  SELECT pg_catalog.jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'governorate', p.governorate,
    'account_status', p.account_status
  )
  INTO v_seller
  FROM public.profiles p
  WHERE p.id = v_tx.seller_id;

  SELECT pg_catalog.jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'governorate', p.governorate,
    'account_status', p.account_status
  )
  INTO v_buyer
  FROM public.profiles p
  WHERE p.id = v_tx.buyer_id;

  SELECT pg_catalog.jsonb_build_object(
    'id', sr.id,
    'rating', sr.rating,
    'comment', sr.comment,
    'created_at', sr.created_at,
    'updated_at', sr.updated_at
  )
  INTO v_rating
  FROM public.seller_ratings sr
  WHERE sr.transaction_id = v_tx.id;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_tx.id,
    'status', v_tx.status,
    'transaction_type', v_tx.transaction_type,
    'conversation_id', v_tx.conversation_id,
    'seller_confirmed_at', v_tx.seller_confirmed_at,
    'buyer_confirmed_at', v_tx.buyer_confirmed_at,
    'completed_at', v_tx.completed_at,
    'cancelled_by', v_tx.cancelled_by,
    'cancelled_at', v_tx.cancelled_at,
    'created_at', v_tx.created_at,
    'updated_at', v_tx.updated_at,
    'listing', v_listing,
    'seller', v_seller,
    'buyer', v_buyer,
    'rating', v_rating
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_transaction_detail(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_transaction_detail(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_list_seller_ratings (requires ratings.read)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_seller_ratings(
  p_min_rating integer DEFAULT NULL,
  p_max_rating integer DEFAULT NULL,
  p_search text DEFAULT NULL,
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
  v_min integer := CASE WHEN p_min_rating IS NULL THEN NULL ELSE LEAST(5, GREATEST(1, p_min_rating)) END;
  v_max integer := CASE WHEN p_max_rating IS NULL THEN NULL ELSE LEAST(5, GREATEST(1, p_max_rating)) END;
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_summaries jsonb := '[]'::jsonb;
  v_overall jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('ratings.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks ratings.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF v_min IS NOT NULL AND v_max IS NOT NULL AND v_min > v_max THEN
    v_min := v_max;
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'total_ratings', pg_catalog.count(*)::integer,
    'average_rating', CASE WHEN pg_catalog.count(*) = 0 THEN NULL ELSE pg_catalog.round(pg_catalog.avg(sr.rating)::numeric, 1)::float8 END,
    'rated_sellers_count', pg_catalog.count(DISTINCT sr.seller_id)::integer
  )
  INTO v_overall
  FROM public.seller_ratings sr;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.seller_ratings sr
  LEFT JOIN public.profiles s ON s.id = sr.seller_id
  LEFT JOIN public.profiles r ON r.id = sr.rater_id
  LEFT JOIN public.listings l ON l.id = sr.listing_id
  WHERE (v_min IS NULL OR sr.rating >= v_min)
    AND (v_max IS NULL OR sr.rating <= v_max)
    AND (
      v_search IS NULL
      OR COALESCE(sr.comment, '') ILIKE '%' || v_search || '%'
      OR COALESCE(s.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(r.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(l.title, '') ILIKE '%' || v_search || '%'
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'transaction_id', row_data.transaction_id,
        'listing_id', row_data.listing_id,
        'listing_title', row_data.listing_title,
        'seller_id', row_data.seller_id,
        'seller_name', row_data.seller_name,
        'rater_id', row_data.rater_id,
        'rater_name', row_data.rater_name,
        'rating', row_data.rating,
        'comment', row_data.comment,
        'created_at', row_data.created_at
      )
      ORDER BY row_data.created_at DESC, row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      sr.id,
      sr.transaction_id,
      sr.listing_id,
      l.title AS listing_title,
      sr.seller_id,
      s.full_name AS seller_name,
      sr.rater_id,
      r.full_name AS rater_name,
      sr.rating,
      sr.comment,
      sr.created_at
    FROM public.seller_ratings sr
    LEFT JOIN public.profiles s ON s.id = sr.seller_id
    LEFT JOIN public.profiles r ON r.id = sr.rater_id
    LEFT JOIN public.listings l ON l.id = sr.listing_id
    WHERE (v_min IS NULL OR sr.rating >= v_min)
      AND (v_max IS NULL OR sr.rating <= v_max)
      AND (
        v_search IS NULL
        OR COALESCE(sr.comment, '') ILIKE '%' || v_search || '%'
        OR COALESCE(s.full_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(r.full_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(l.title, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY sr.created_at DESC, sr.id ASC
    LIMIT v_page_size
    OFFSET v_offset
  ) row_data;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'seller_id', sum_row.seller_id,
        'seller_name', sum_row.seller_name,
        'ratings_count', sum_row.ratings_count,
        'average_rating', sum_row.average_rating
      )
      ORDER BY sum_row.ratings_count DESC, sum_row.average_rating DESC
    ),
    '[]'::jsonb
  )
  INTO v_summaries
  FROM (
    SELECT
      srs.seller_id,
      COALESCE(p.full_name, 'بائع') AS seller_name,
      srs.ratings_count,
      srs.average_rating
    FROM public.seller_rating_summaries srs
    LEFT JOIN public.profiles p ON p.id = srs.seller_id
    ORDER BY srs.ratings_count DESC, srs.average_rating DESC
    LIMIT 10
  ) sum_row;

  RETURN pg_catalog.jsonb_build_object(
    'overall', v_overall,
    'summaries', v_summaries,
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_seller_ratings(integer, integer, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_seller_ratings(integer, integer, text, integer, integer)
  TO authenticated;
