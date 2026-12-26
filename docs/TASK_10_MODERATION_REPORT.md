# BIDAL Admin Dashboard — Task 10: Reports & Content Moderation Report

**Date:** 2026-12-26  
**Project:** BIDAL Admin Dashboard (`admin-dashboard/`) & Shared Supabase Backend (`crlskecxfavjcywlqspl`)  
**Status:** Completed & Verified (All Live PostgreSQL, State Machine, Concurrency, Privacy, Build, and RBAC Tests Passed; No Git commit/push)

---

## 1. Schema Extension & Strict State Machine

Following explicit approval, additive migration `supabase/migrations/20261226160000_add_reports_moderation_support.sql` was applied (preserving all existing mobile report statuses and categories):

- **Verified Existing Schema Values Used (Zero Invented Statuses/Reasons):**
  - Statuses: `open`, `reviewing`, `resolved`, `dismissed`
  - Categories (`reason`): `spam`, `inappropriate`, `scam`, `wrong_category`, `already_sold`, `other`
- **Added Triage & Moderation Columns on `public.reports`:**
  - `priority` (`low` | `normal` | `high` | `urgent`, default `'normal'`)
  - `reviewed_by` (`uuid` FK → `auth.users(id) ON DELETE SET NULL`)
  - `reviewed_at` (`timestamptz`)
  - `resolution_note` (`text`, 3..500 chars when set)
  - `updated_at` (`timestamptz NOT NULL DEFAULT now()`)
  - Index `idx_reports_status_priority_created (status, priority, created_at DESC)`.
- **Strict State Machine (Enforced in Both PostgreSQL & TypeScript):**
  - `open` → `reviewing` | `resolved` | `dismissed`
  - `reviewing` → `resolved` | `dismissed`
  - `resolved` & `dismissed` → **Terminal states** (invalid transitions & duplicate processing rejected with `22023 INVALID_REPORT_TRANSITION`).
- **Three Least-Privilege RPCs (`SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL FROM PUBLIC, anon`):**
  1. `public.admin_list_reports(p_status, p_reason, p_priority, p_search, p_page, p_page_size)` — requires **`reports.read`** (`super_admin`, `moderator`, `support`; denied for `analyst`, students, `anon`). Ordered by priority (`urgent → high → normal → low`) then recency.
  2. `public.admin_get_report_detail(p_report_id)` — requires **`reports.read`**. Returns minimal reporter/target references, `target_conversation_id` metadata only (**NEVER queries `public.messages`**), and `moderation_history` from `public.admin_audit_logs`.
  3. `public.admin_transition_report(p_report_id, p_new_status, p_resolution_note, p_priority, p_expected_updated_at)` — requires **`reports.resolve`** (`super_admin`, `moderator` ONLY; **`support` and `analyst` denied**). Acquires `FOR UPDATE` row lock, verifies optimistic concurrency (`40001 CONCURRENT_MODIFICATION`), enforces state machine, and writes atomic audit log (`report.review`, `report.resolve`, `report.dismiss`).
- **Live Types Updated:** `admin-dashboard/src/lib/supabase/database.types.ts` regenerated (`32,400` bytes).

---

## 2. Privacy & Per-Action Permission Enforcement

- **Private Messages Strictly Excluded:** Zero queries to `public.messages`. Conversation reports display a clear privacy notice indicating private chat content is never exposed in the admin dashboard.
- **Data Minimization:** Reporter and reported user references show only `id`, `full_name`, `governorate`, and `account_status` (zero email, zero `school_name`, zero addresses).
- **Granular Action Permissions (Never Bundled):**
  - View reports list/detail → **`reports.read`**
  - Start review / Resolve / Dismiss report → **`reports.resolve`** (`transitionReportAction`)
  - Hide reported listing → **`listings.moderate`** (`moderateListingAction`)
  - Suspend reported user → **`users.suspend`** (`setUserAccountStatusAction`)

---

## 3. Feature Architecture (`admin-dashboard/src/features/reports/`)

- `types/report.types.ts` — Domain types (`AdminReportListItem`, `AdminReportDetail`, `ReportModerationEvent`, `PaginatedReportsResult`, `TransitionedReportResult`).
- `schemas/report-moderation.schema.ts` — `canTransitionReportStatus`, `getAllowedReportTransitions`, `normalizeReportListFilters`, `transitionReportSchema` (Zod).
- `utils/report-helpers.ts` — Arabic labels and badge mappings for statuses, categories, priorities, target types, and audit actions.
- `repositories/reports.repository.ts`, `services/reports.service.ts`, `actions/reports.actions.ts` — Server-only repository, service, and Server Action.
- `hooks/use-reports-filters.ts`, `components/reports-table.tsx`, `components/report-moderation-panel.tsx`, `components/report-detail-view.tsx`.
- Routes enabled: `/reports` (`src/app/(dashboard)/reports/page.tsx`), `/reports/[id]` (`src/app/(dashboard)/reports/[id]/page.tsx`), and `reports` activated in `src/config/navigation.ts`.

---

## 4. Verification & Test Results

### 4.1 Live PostgreSQL Tests (`BEGIN; ... ROLLBACK;` on `crlskecxfavjcywlqspl`)
- **Result:** **`ALL_LIVE_POSTGRES_REPORTS_TESTS_PASSED`**
- Verified `anon`, student, and `analyst` denied (`42501`).
- Verified `support` allowed read/filter/detail (`reports.read`) with zero `messages`, `email`, or `school_name` keys, and **denied** (`42501`) on `admin_transition_report`.
- Verified missing report UUID returns `NULL` on detail and raises `P0002` (`REPORT_NOT_FOUND`) on transition.
- Verified `open → reviewing → resolved` succeeds with atomic audit trail (`2` history entries), stale `p_expected_updated_at` raises `40001` (`CONCURRENT_MODIFICATION`), and duplicate/invalid transitions (`resolved → resolved`, `resolved → dismissed`) raise `22023` (`INVALID_REPORT_TRANSITION`).
- **Supabase Security Advisor:** `0` errors, `0` `anon` findings, `0` `search_path` warnings.

### 4.2 Next.js Build, Static Analysis & Automated Test Suites (`admin-dashboard/`)

| Check | Command | Result |
| --- | --- | --- |
| Prettier Formatting | `npm run format:check` | **PASS** |
| TypeScript Strict Mode | `npm run typecheck` | **PASS** (`0` errors) |
| ESLint | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| Production Build | `npm run build` | **PASS** (`/`, `/login`, `/users`, `/users/[id]`, `/listings`, `/listings/[id]`, `/reports`, `/reports/[id]`) |
| Reports Module Suite | `node scripts/test-reports-module.mjs` | **PASS (3/3)** — State machine invalid/duplicate transitions, note validation, unauthorized decisions, missing refs, concurrent conflict `40001`, failure recovery |
| Listings Module Regression | `node scripts/test-listings-module.mjs` | **PASS (3/3)** |
| Users Module Regression | `node scripts/test-users-module.mjs` | **PASS (4/4)** |
| Overview Analytics Regression | `node scripts/test-overview-analytics.mjs` | **PASS (4/4)** |
| UI Foundation Audit | `node scripts/test-ui-foundation.mjs` | **PASS (5/5)** |
| RBAC Regression Suite | `node scripts/test-admin-rbac.mjs` | **PASS (4/4)** |
| Auth Regression Suite | `node scripts/test-admin-auth.mjs` | **PASS (5/5)** |
| Supabase Integration Suite | `node scripts/test-supabase-integration.mjs` | **PASS (8/8)** — 21 client JS chunks scanned, 0 secrets leaked |
| Privacy & UI Isolation | Static scans on `reports/` | **PASS** — 0 direct Supabase imports in UI/pages; 0 `messages` table queries |
