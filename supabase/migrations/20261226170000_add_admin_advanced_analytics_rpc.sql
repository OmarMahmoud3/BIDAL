-- ============================================================================
-- BIDAL Admin Dashboard — Task 13: Advanced Analytics & Reporting RPC
-- Migration: 20261226170000_add_admin_advanced_analytics_rpc.sql
--
-- Scope (100% read-only & additive; zero table, RLS, or mobile app changes):
--   - public.admin_get_advanced_analytics(p_from timestamptz, p_to timestamptz)
--   - Enforces `analytics.read` strictly on the server via
--     `private.current_user_has_admin_permission('analytics.read')`.
--   - Server-side PostgreSQL aggregations (zero PII, zero full-table downloads).
--   - Includes equal-length previous comparison period [v_prev_from, v_prev_to)
--     with non-overlapping boundary semantics.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_advanced_analytics(
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_to timestamptz := COALESCE(p_to, v_now);
  v_from timestamptz := COALESCE(p_from, v_to - interval '30 days');
  v_tmp timestamptz;
  v_span interval;
  v_prev_from timestamptz;
  v_prev_to timestamptz;
  v_summary jsonb;
  v_users_daily jsonb;
  v_listings_daily jsonb;
  v_listings_by_category jsonb;
  v_listings_by_mode jsonb;
  v_transactions_daily jsonb;
  v_transactions_by_type jsonb;
  v_reports_daily jsonb;
  v_reports_by_status jsonb;
  v_reports_by_reason jsonb;
  v_moderation_perf jsonb;
BEGIN
  -- 1. Enforce server-side RBAC authorization (deny by default)
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('analytics.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks analytics.read permission.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Normalize & bound date range (swap inverted, clamp to max 365 days)
  IF v_from > v_to THEN
    v_tmp := v_from;
    v_from := v_to;
    v_to := v_tmp;
  END IF;

  IF (v_to - v_from) > interval '365 days' THEN
    v_from := v_to - interval '365 days';
  END IF;

  -- Equal-length previous period immediately before v_from: [v_prev_from, v_prev_to)
  v_span := GREATEST(v_to - v_from, interval '1 day');
  v_prev_to := v_from;
  v_prev_from := v_from - v_span;

  -- 3. Summary metrics + comparison period totals (zero PII)
  SELECT pg_catalog.jsonb_build_object(
    'total_users', (SELECT pg_catalog.count(*)::integer FROM public.profiles),
    'users_before_range', (
      SELECT pg_catalog.count(*)::integer
      FROM public.profiles p
      WHERE p.created_at < v_from
    ),
    'new_users', (
      SELECT pg_catalog.count(*)::integer
      FROM public.profiles p
      WHERE p.created_at >= v_from AND p.created_at <= v_to
    ),
    'prev_new_users', (
      SELECT pg_catalog.count(*)::integer
      FROM public.profiles p
      WHERE p.created_at >= v_prev_from AND p.created_at < v_prev_to
    ),
    'new_listings', (
      SELECT pg_catalog.count(*)::integer
      FROM public.listings l
      WHERE l.created_at >= v_from AND l.created_at <= v_to
    ),
    'prev_new_listings', (
      SELECT pg_catalog.count(*)::integer
      FROM public.listings l
      WHERE l.created_at >= v_prev_from AND l.created_at < v_prev_to
    ),
    'active_listings', (
      SELECT pg_catalog.count(*)::integer
      FROM public.listings l
      WHERE l.status = 'active'
    ),
    'transactions_created', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.created_at >= v_from AND t.created_at <= v_to
    ),
    'prev_transactions_created', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.created_at >= v_prev_from AND t.created_at < v_prev_to
    ),
    'transactions_completed', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.status = 'completed'
        AND t.completed_at IS NOT NULL
        AND t.completed_at >= v_from
        AND t.completed_at <= v_to
    ),
    'prev_transactions_completed', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.status = 'completed'
        AND t.completed_at IS NOT NULL
        AND t.completed_at >= v_prev_from
        AND t.completed_at < v_prev_to
    ),
    'reports_created', (
      SELECT pg_catalog.count(*)::integer
      FROM public.reports r
      WHERE r.created_at >= v_from AND r.created_at <= v_to
    ),
    'prev_reports_created', (
      SELECT pg_catalog.count(*)::integer
      FROM public.reports r
      WHERE r.created_at >= v_prev_from AND r.created_at < v_prev_to
    ),
    'open_reports_now', (
      SELECT pg_catalog.count(*)::integer
      FROM public.reports r
      WHERE r.status IN ('open', 'in_review')
    )
  ) INTO v_summary;

  -- 4. User registrations daily (UTC)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('date', d.day_str, 'count', d.cnt)
      ORDER BY d.day_str ASC
    ),
    '[]'::jsonb
  )
  INTO v_users_daily
  FROM (
    SELECT
      pg_catalog.to_char(pg_catalog.date_trunc('day', p.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
      pg_catalog.count(*)::integer AS cnt
    FROM public.profiles p
    WHERE p.created_at >= v_from AND p.created_at <= v_to
    GROUP BY 1
  ) d;

  -- 5. Listings created daily (UTC)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('date', d.day_str, 'count', d.cnt)
      ORDER BY d.day_str ASC
    ),
    '[]'::jsonb
  )
  INTO v_listings_daily
  FROM (
    SELECT
      pg_catalog.to_char(pg_catalog.date_trunc('day', l.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
      pg_catalog.count(*)::integer AS cnt
    FROM public.listings l
    WHERE l.created_at >= v_from AND l.created_at <= v_to
    GROUP BY 1
  ) d;

  -- 6. Listings by category within range (top 15)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'category_id', c.category_id,
        'name_ar', c.name_ar,
        'count', c.cnt
      )
      ORDER BY c.cnt DESC, c.name_ar ASC
    ),
    '[]'::jsonb
  )
  INTO v_listings_by_category
  FROM (
    SELECT
      l.category_id,
      COALESCE(cat.name_ar, 'غير مصنف') AS name_ar,
      pg_catalog.count(*)::integer AS cnt
    FROM public.listings l
    LEFT JOIN public.categories cat ON cat.id = l.category_id
    WHERE l.created_at >= v_from AND l.created_at <= v_to
    GROUP BY l.category_id, cat.name_ar
    ORDER BY cnt DESC, name_ar ASC
    LIMIT 15
  ) c;

  -- 7. Listings by mode (sale, exchange, free — listing mode activity, NOT payments)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('mode', m.listing_mode, 'count', m.cnt)
      ORDER BY m.cnt DESC, m.listing_mode ASC
    ),
    '[]'::jsonb
  )
  INTO v_listings_by_mode
  FROM (
    SELECT l.listing_mode, pg_catalog.count(*)::integer AS cnt
    FROM public.listings l
    WHERE l.created_at >= v_from AND l.created_at <= v_to
    GROUP BY l.listing_mode
  ) m;

  -- 8. Transactions daily (created vs completed by UTC day)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'date', td.day_str,
        'created_count', td.created_cnt,
        'completed_count', td.completed_cnt
      )
      ORDER BY td.day_str ASC
    ),
    '[]'::jsonb
  )
  INTO v_transactions_daily
  FROM (
    SELECT
      day_str,
      SUM(created_cnt)::integer AS created_cnt,
      SUM(completed_cnt)::integer AS completed_cnt
    FROM (
      SELECT
        pg_catalog.to_char(pg_catalog.date_trunc('day', t.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
        pg_catalog.count(*)::integer AS created_cnt,
        0::integer AS completed_cnt
      FROM public.transactions t
      WHERE t.created_at >= v_from AND t.created_at <= v_to
      GROUP BY 1
      UNION ALL
      SELECT
        pg_catalog.to_char(pg_catalog.date_trunc('day', t.completed_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
        0::integer AS created_cnt,
        pg_catalog.count(*)::integer AS completed_cnt
      FROM public.transactions t
      WHERE t.status = 'completed'
        AND t.completed_at IS NOT NULL
        AND t.completed_at >= v_from
        AND t.completed_at <= v_to
      GROUP BY 1
    ) combined
    GROUP BY day_str
  ) td;

  -- 9. Transactions by type within range
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'type', tt.transaction_type,
        'total_count', tt.total_cnt,
        'completed_count', tt.completed_cnt
      )
      ORDER BY tt.total_cnt DESC, tt.transaction_type ASC
    ),
    '[]'::jsonb
  )
  INTO v_transactions_by_type
  FROM (
    SELECT
      t.transaction_type,
      pg_catalog.count(*)::integer AS total_cnt,
      pg_catalog.count(*) FILTER (WHERE t.status = 'completed')::integer AS completed_cnt
    FROM public.transactions t
    WHERE t.created_at >= v_from AND t.created_at <= v_to
    GROUP BY t.transaction_type
  ) tt;

  -- 10. Reports daily (UTC)
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('date', d.day_str, 'count', d.cnt)
      ORDER BY d.day_str ASC
    ),
    '[]'::jsonb
  )
  INTO v_reports_daily
  FROM (
    SELECT
      pg_catalog.to_char(pg_catalog.date_trunc('day', r.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
      pg_catalog.count(*)::integer AS cnt
    FROM public.reports r
    WHERE r.created_at >= v_from AND r.created_at <= v_to
    GROUP BY 1
  ) d;

  -- 11. Reports by status & by reason within range
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('status', s.status, 'count', s.cnt)
      ORDER BY s.cnt DESC, s.status ASC
    ),
    '[]'::jsonb
  )
  INTO v_reports_by_status
  FROM (
    SELECT r.status, pg_catalog.count(*)::integer AS cnt
    FROM public.reports r
    WHERE r.created_at >= v_from AND r.created_at <= v_to
    GROUP BY r.status
  ) s;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('reason', rr.reason, 'count', rr.cnt)
      ORDER BY rr.cnt DESC, rr.reason ASC
    ),
    '[]'::jsonb
  )
  INTO v_reports_by_reason
  FROM (
    SELECT r.reason, pg_catalog.count(*)::integer AS cnt
    FROM public.reports r
    WHERE r.created_at >= v_from AND r.created_at <= v_to
    GROUP BY r.reason
    ORDER BY cnt DESC, reason ASC
    LIMIT 10
  ) rr;

  -- 12. Moderation performance (reviewed reports in range)
  SELECT pg_catalog.jsonb_build_object(
    'reviewed_in_range', pg_catalog.count(*)::integer,
    'resolved_in_range', pg_catalog.count(*) FILTER (WHERE r.status = 'resolved')::integer,
    'dismissed_in_range', pg_catalog.count(*) FILTER (WHERE r.status = 'dismissed')::integer,
    'open_backlog', (
      SELECT pg_catalog.count(*)::integer
      FROM public.reports ro
      WHERE ro.status IN ('open', 'in_review')
    ),
    'avg_resolution_hours', ROUND(
      AVG(EXTRACT(EPOCH FROM (r.reviewed_at - r.created_at)) / 3600.0)::numeric,
      2
    ),
    'median_resolution_hours', ROUND(
      (PERCENTILE_CONT(0.5) WITHIN GROUP (
        ORDER BY EXTRACT(EPOCH FROM (r.reviewed_at - r.created_at)) / 3600.0
      ))::numeric,
      2
    )
  )
  INTO v_moderation_perf
  FROM public.reports r
  WHERE r.reviewed_at IS NOT NULL
    AND r.reviewed_at >= v_from
    AND r.reviewed_at <= v_to
    AND r.reviewed_at >= r.created_at;

  RETURN pg_catalog.jsonb_build_object(
    'range', pg_catalog.jsonb_build_object(
      'from', v_from,
      'to', v_to,
      'prev_from', v_prev_from,
      'prev_to', v_prev_to
    ),
    'summary', v_summary,
    'user_registrations_daily', v_users_daily,
    'listings_created_daily', v_listings_daily,
    'listings_by_category', v_listings_by_category,
    'listings_by_mode', v_listings_by_mode,
    'transactions_daily', v_transactions_daily,
    'transactions_by_type', v_transactions_by_type,
    'reports_daily', v_reports_daily,
    'reports_by_status', v_reports_by_status,
    'reports_by_reason', v_reports_by_reason,
    'moderation_performance', v_moderation_perf
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_advanced_analytics(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_advanced_analytics(timestamptz, timestamptz)
  TO authenticated;
