-- ============================================================================
-- BIDAL Admin Dashboard — Task 7: Admin Overview & Dashboard Analytics RPC
-- Migration: 20261226150000_add_admin_overview_analytics_rpc.sql
--
-- Scope (Read-only, zero table schema or existing RLS changes):
--   - public.admin_get_overview_analytics(p_from timestamptz, p_to timestamptz)
--   - Enforces `overview.read` strictly on the server via
--     `private.current_user_has_admin_permission('overview.read')`.
--   - Aggregates counts and distributions server-side in PostgreSQL (zero PII,
--     zero full-table fetches, zero private message content).
--   - Includes recent `admin_audit_logs` ONLY when caller also holds
--     `audit_logs.read` (super_admin only).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_overview_analytics(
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
  v_can_read_audit boolean := false;
  v_totals jsonb;
  v_users_over_time jsonb;
  v_listings_by_category jsonb;
  v_listings_by_status jsonb;
  v_transactions_by_status jsonb;
  v_recent_activity jsonb := '[]'::jsonb;
BEGIN
  -- 1. Enforce server-side RBAC authorization (deny by default)
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('overview.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks overview.read permission.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Normalize & bound date range (max 365 days; swap if inverted)
  IF v_from > v_to THEN
    v_from := v_to - interval '30 days';
  END IF;

  IF (v_to - v_from) > interval '365 days' THEN
    v_from := v_to - interval '365 days';
  END IF;

  v_can_read_audit := private.current_user_has_admin_permission('audit_logs.read');

  -- 3. Server-side aggregate totals (no PII)
  SELECT pg_catalog.jsonb_build_object(
    'total_users', (SELECT pg_catalog.count(*)::integer FROM public.profiles),
    'new_users_in_range', (
      SELECT pg_catalog.count(*)::integer
      FROM public.profiles p
      WHERE p.created_at >= v_from AND p.created_at <= v_to
    ),
    'total_listings', (SELECT pg_catalog.count(*)::integer FROM public.listings),
    'active_listings', (
      SELECT pg_catalog.count(*)::integer
      FROM public.listings l
      WHERE l.status = 'active'
    ),
    'listings_in_range', (
      SELECT pg_catalog.count(*)::integer
      FROM public.listings l
      WHERE l.created_at >= v_from AND l.created_at <= v_to
    ),
    'total_reports', (SELECT pg_catalog.count(*)::integer FROM public.reports),
    'open_reports', (
      SELECT pg_catalog.count(*)::integer
      FROM public.reports r
      WHERE r.status = 'open'
    ),
    'total_transactions', (SELECT pg_catalog.count(*)::integer FROM public.transactions),
    'transactions_in_range', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.created_at >= v_from AND t.created_at <= v_to
    ),
    'completed_transactions', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.status = 'completed'
    ),
    'pending_transactions', (
      SELECT pg_catalog.count(*)::integer
      FROM public.transactions t
      WHERE t.status = 'pending_buyer_confirmation'
    )
  ) INTO v_totals;

  -- 4. New users over time (grouped by UTC day within [v_from, v_to])
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('date', d.day_str, 'count', d.cnt)
      ORDER BY d.day_str ASC
    ),
    '[]'::jsonb
  )
  INTO v_users_over_time
  FROM (
    SELECT
      pg_catalog.to_char(pg_catalog.date_trunc('day', p.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day_str,
      pg_catalog.count(*)::integer AS cnt
    FROM public.profiles p
    WHERE p.created_at >= v_from AND p.created_at <= v_to
    GROUP BY 1
  ) d;

  -- 5. Listings by category (top 10 categories with listings in range or all-time if unfiltered)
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
    WHERE (p_from IS NULL OR l.created_at >= v_from)
      AND (p_to IS NULL OR l.created_at <= v_to)
    GROUP BY l.category_id, cat.name_ar
    ORDER BY cnt DESC, name_ar ASC
    LIMIT 10
  ) c;

  -- 6. Listing status distribution
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('status', s.status, 'count', s.cnt)
      ORDER BY s.cnt DESC, s.status ASC
    ),
    '[]'::jsonb
  )
  INTO v_listings_by_status
  FROM (
    SELECT l.status, pg_catalog.count(*)::integer AS cnt
    FROM public.listings l
    WHERE (p_from IS NULL OR l.created_at >= v_from)
      AND (p_to IS NULL OR l.created_at <= v_to)
    GROUP BY l.status
  ) s;

  -- 7. Transaction status distribution
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('status', ts.status, 'count', ts.cnt)
      ORDER BY ts.cnt DESC, ts.status ASC
    ),
    '[]'::jsonb
  )
  INTO v_transactions_by_status
  FROM (
    SELECT t.status, pg_catalog.count(*)::integer AS cnt
    FROM public.transactions t
    WHERE (p_from IS NULL OR t.created_at >= v_from)
      AND (p_to IS NULL OR t.created_at <= v_to)
    GROUP BY t.status
  ) ts;

  -- 8. Recent administrative activity (strictly gated by audit_logs.read)
  IF v_can_read_audit THEN
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', a.id,
          'action', a.action,
          'entity_type', a.entity_type,
          'actor_role', a.actor_role,
          'reason', a.reason,
          'created_at', a.created_at
        )
        ORDER BY a.created_at DESC
      ),
      '[]'::jsonb
    )
    INTO v_recent_activity
    FROM (
      SELECT id, action, entity_type, actor_role, reason, created_at
      FROM public.admin_audit_logs
      ORDER BY created_at DESC
      LIMIT 10
    ) a;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'range', pg_catalog.jsonb_build_object('from', v_from, 'to', v_to),
    'can_read_audit', v_can_read_audit,
    'totals', v_totals,
    'users_over_time', v_users_over_time,
    'listings_by_category', v_listings_by_category,
    'listings_by_status', v_listings_by_status,
    'transactions_by_status', v_transactions_by_status,
    'recent_admin_activity', v_recent_activity
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_overview_analytics(timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_overview_analytics(timestamptz, timestamptz)
  TO authenticated;
