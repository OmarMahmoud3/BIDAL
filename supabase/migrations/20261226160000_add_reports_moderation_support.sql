-- ============================================================================
-- BIDAL Admin Dashboard — Task 10: Reports & Content Moderation
-- Migration: 20261226160000_add_reports_moderation_support.sql
--
-- Scope (Additive — preserves existing mobile report statuses & privacy):
--   1. Add priority, reviewed_by, reviewed_at, resolution_note, updated_at to public.reports
--   2. Add least-privilege, state-machine-enforced RPCs:
--      - public.admin_list_reports (requires reports.read)
--      - public.admin_get_report_detail (requires reports.read; NEVER reads messages)
--      - public.admin_transition_report (requires reports.resolve + FOR UPDATE +
--        optimistic concurrency + strict state machine + atomic audit log)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.reports with triage & moderation metadata
-- ----------------------------------------------------------------------------

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS reviewed_by uuid NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS resolution_note text NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_reports_priority'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT chk_reports_priority
      CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_reports_resolution_note_len'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT chk_reports_resolution_note_len
      CHECK (
        resolution_note IS NULL
        OR char_length(btrim(resolution_note)) BETWEEN 3 AND 500
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_reports_reviewed_by'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT fk_reports_reviewed_by
      FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reports_status_priority_created
  ON public.reports (status, priority, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_list_reports (requires reports.read; zero private messages)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_reports(
  p_status text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_priority text DEFAULT NULL,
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
  v_reason text := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
  v_priority text := NULLIF(pg_catalog.btrim(COALESCE(p_priority, '')), '');
  v_search text := NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '');
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('reports.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks reports.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('open', 'reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'INVALID_REPORT_STATUS: Unsupported report status filter.'
      USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL
     AND v_reason NOT IN ('spam', 'inappropriate', 'scam', 'wrong_category', 'already_sold', 'other')
  THEN
    RAISE EXCEPTION 'INVALID_REPORT_REASON: Unsupported report reason filter.'
      USING ERRCODE = '22023';
  END IF;

  IF v_priority IS NOT NULL AND v_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'INVALID_REPORT_PRIORITY: Unsupported report priority filter.'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.count(*)::integer
  INTO v_total
  FROM public.reports r
  LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
  LEFT JOIN public.profiles tu ON tu.id = r.target_user_id
  LEFT JOIN public.listings tl ON tl.id = r.target_listing_id
  WHERE (v_status IS NULL OR r.status = v_status)
    AND (v_reason IS NULL OR r.reason = v_reason)
    AND (v_priority IS NULL OR r.priority = v_priority)
    AND (
      v_search IS NULL
      OR r.id::text = v_search
      OR COALESCE(r.details, '') ILIKE '%' || v_search || '%'
      OR COALESCE(rep.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(tu.full_name, '') ILIKE '%' || v_search || '%'
      OR COALESCE(tl.title, '') ILIKE '%' || v_search || '%'
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', row_data.id,
        'reason', row_data.reason,
        'status', row_data.status,
        'priority', row_data.priority,
        'target_type', row_data.target_type,
        'target_listing_id', row_data.target_listing_id,
        'target_listing_title', row_data.target_listing_title,
        'target_user_id', row_data.target_user_id,
        'target_user_name', row_data.target_user_name,
        'has_conversation_target', row_data.has_conversation_target,
        'reporter_id', row_data.reporter_id,
        'reporter_name', row_data.reporter_name,
        'created_at', row_data.created_at,
        'updated_at', row_data.updated_at,
        'reviewed_at', row_data.reviewed_at
      )
      ORDER BY
        CASE row_data.priority
          WHEN 'urgent' THEN 1
          WHEN 'high' THEN 2
          WHEN 'normal' THEN 3
          ELSE 4
        END ASC,
        row_data.created_at DESC,
        row_data.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      r.id,
      r.reason,
      r.status,
      r.priority,
      CASE
        WHEN r.target_listing_id IS NOT NULL THEN 'listing'
        WHEN r.target_user_id IS NOT NULL THEN 'user'
        ELSE 'conversation'
      END AS target_type,
      r.target_listing_id,
      tl.title AS target_listing_title,
      r.target_user_id,
      tu.full_name AS target_user_name,
      (r.target_conversation_id IS NOT NULL) AS has_conversation_target,
      r.reporter_id,
      COALESCE(rep.full_name, 'مستخدم') AS reporter_name,
      r.created_at,
      r.updated_at,
      r.reviewed_at
    FROM public.reports r
    LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
    LEFT JOIN public.profiles tu ON tu.id = r.target_user_id
    LEFT JOIN public.listings tl ON tl.id = r.target_listing_id
    WHERE (v_status IS NULL OR r.status = v_status)
      AND (v_reason IS NULL OR r.reason = v_reason)
      AND (v_priority IS NULL OR r.priority = v_priority)
      AND (
        v_search IS NULL
        OR r.id::text = v_search
        OR COALESCE(r.details, '') ILIKE '%' || v_search || '%'
        OR COALESCE(rep.full_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(tu.full_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(tl.title, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY
      CASE r.priority
        WHEN 'urgent' THEN 1
        WHEN 'high' THEN 2
        WHEN 'normal' THEN 3
        ELSE 4
      END ASC,
      r.created_at DESC,
      r.id ASC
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

REVOKE ALL ON FUNCTION public.admin_list_reports(text, text, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_reports(text, text, text, text, integer, integer)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_get_report_detail (requires reports.read; NO private messages)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_get_report_detail(p_report_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_reporter jsonb;
  v_target_user jsonb := NULL;
  v_target_listing jsonb := NULL;
  v_history jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.current_user_has_admin_permission('reports.read') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks reports.read permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_REPORT_ID: Report UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_report
  FROM public.reports r
  WHERE r.id = p_report_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'governorate', p.governorate,
    'account_status', p.account_status
  )
  INTO v_reporter
  FROM public.profiles p
  WHERE p.id = v_report.reporter_id;

  IF v_report.target_user_id IS NOT NULL THEN
    SELECT pg_catalog.jsonb_build_object(
      'id', p.id,
      'full_name', p.full_name,
      'governorate', p.governorate,
      'account_status', p.account_status
    )
    INTO v_target_user
    FROM public.profiles p
    WHERE p.id = v_report.target_user_id;
  END IF;

  IF v_report.target_listing_id IS NOT NULL THEN
    SELECT pg_catalog.jsonb_build_object(
      'id', l.id,
      'title', l.title,
      'status', l.status,
      'owner_id', l.owner_id,
      'updated_at', l.updated_at
    )
    INTO v_target_listing
    FROM public.listings l
    WHERE l.id = v_report.target_listing_id;
  END IF;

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
    WHERE entity_type = 'report'
      AND entity_id = p_report_id
    ORDER BY created_at DESC
    LIMIT 20
  ) h;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_report.id,
    'reason', v_report.reason,
    'details', v_report.details,
    'status', v_report.status,
    'priority', v_report.priority,
    'resolution_note', v_report.resolution_note,
    'reviewed_at', v_report.reviewed_at,
    'created_at', v_report.created_at,
    'updated_at', v_report.updated_at,
    'target_conversation_id', v_report.target_conversation_id,
    'reporter', v_reporter,
    'target_user', v_target_user,
    'target_listing', v_target_listing,
    'moderation_history', v_history
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_report_detail(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_report_detail(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_transition_report (requires reports.resolve + state machine)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_transition_report(
  p_report_id uuid,
  p_new_status text,
  p_resolution_note text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  report_id uuid,
  status text,
  priority text,
  resolution_note text,
  reviewed_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_clean_note text := NULLIF(pg_catalog.btrim(COALESCE(p_resolution_note, '')), '');
  v_existing public.reports%ROWTYPE;
  v_next_priority text;
  v_action text;
  v_allowed boolean := false;
BEGIN
  IF v_actor_id IS NULL OR NOT private.current_user_has_admin_permission('reports.resolve') THEN
    RAISE EXCEPTION 'FORBIDDEN: Caller lacks reports.resolve permission.'
      USING ERRCODE = '42501';
  END IF;

  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_REPORT_ID: Report UUID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN ('reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'INVALID_REPORT_STATUS: Target status must be reviewing, resolved, or dismissed.'
      USING ERRCODE = '22023';
  END IF;

  IF p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'INVALID_REPORT_PRIORITY: Priority must be low, normal, high, or urgent.'
      USING ERRCODE = '22023';
  END IF;

  IF p_new_status IN ('resolved', 'dismissed') THEN
    IF v_clean_note IS NULL OR pg_catalog.char_length(v_clean_note) < 3 OR pg_catalog.char_length(v_clean_note) > 500 THEN
      RAISE EXCEPTION 'INVALID_RESOLUTION_NOTE: Resolution note (3..500 chars) is required for resolved/dismissed.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF v_clean_note IS NOT NULL AND (pg_catalog.char_length(v_clean_note) < 3 OR pg_catalog.char_length(v_clean_note) > 500) THEN
    RAISE EXCEPTION 'INVALID_RESOLUTION_NOTE: Resolution note must be between 3 and 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  -- Lock report row to serialize concurrent moderation decisions
  SELECT *
  INTO v_existing
  FROM public.reports r
  WHERE r.id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REPORT_NOT_FOUND: Report does not exist.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Optimistic concurrency guard
  IF p_expected_updated_at IS NOT NULL
     AND pg_catalog.date_trunc('milliseconds', v_existing.updated_at)
         IS DISTINCT FROM pg_catalog.date_trunc('milliseconds', p_expected_updated_at)
  THEN
    RAISE EXCEPTION 'CONCURRENT_MODIFICATION: Report was modified by another operation. Please refresh and retry.'
      USING ERRCODE = '40001';
  END IF;

  -- Strict state machine (prevents invalid transitions and duplicate terminal processing)
  IF v_existing.status = 'open' AND p_new_status IN ('reviewing', 'resolved', 'dismissed') THEN
    v_allowed := true;
  ELSIF v_existing.status = 'reviewing' AND p_new_status IN ('resolved', 'dismissed') THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_REPORT_TRANSITION: Transition from "%" to "%" is not permitted.', v_existing.status, p_new_status
      USING ERRCODE = '22023';
  END IF;

  v_next_priority := COALESCE(p_priority, v_existing.priority);

  IF p_new_status = 'reviewing' THEN
    v_action := 'report.review';
  ELSIF p_new_status = 'resolved' THEN
    v_action := 'report.resolve';
  ELSE
    v_action := 'report.dismiss';
  END IF;

  UPDATE public.reports r
  SET status = p_new_status,
      priority = v_next_priority,
      resolution_note = COALESCE(v_clean_note, r.resolution_note),
      reviewed_by = v_actor_id,
      reviewed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE r.id = p_report_id;

  PERFORM private.write_admin_audit_log(
    v_action,
    'report',
    p_report_id,
    COALESCE(v_clean_note, 'بدء مراجعة البلاغ'),
    pg_catalog.jsonb_build_object(
      'previous_status', v_existing.status,
      'new_status', p_new_status,
      'previous_priority', v_existing.priority,
      'new_priority', v_next_priority
    )
  );

  RETURN QUERY
  SELECT r.id, r.status, r.priority, r.resolution_note, r.reviewed_at, r.updated_at
  FROM public.reports r
  WHERE r.id = p_report_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_transition_report(uuid, text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_transition_report(uuid, text, text, text, timestamptz)
  TO authenticated;
