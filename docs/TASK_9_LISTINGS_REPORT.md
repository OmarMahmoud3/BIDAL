# BIDAL Admin Dashboard — Task 9: Listings Management Module Report

**Date:** 2026-12-26  
**Project:** BIDAL Admin Dashboard (`admin-dashboard/`) & Shared Supabase Backend (`crlskecxfavjcywlqspl`)  
**Status:** Completed & Verified (All Live PostgreSQL, Next.js, Build, Concurrency, Privacy, and RBAC Tests Passed; No permanent deletion; No Git commit/push)

---

## 1. Database RPCs & Data Integrity

Following explicit approval, additive migration `supabase/migrations/20261226154000_add_admin_listings_moderation_rpcs.sql` was applied (**zero table schema changes, zero modifications to existing RLS policies**):

- **Verified Listing Statuses Only (Zero Invented Values):** Uses the exact 8 statuses enforced by `public.listings`: `draft`, `active`, `paused`, `reserved`, `sold`, `completed`, `archived`, `rejected`.
- **Three Least-Privilege RPCs (`SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL FROM PUBLIC, anon`):**
  1. `public.admin_list_listings(p_search, p_category_id, p_status, p_page, p_page_size)` — requires **`listings.read`** (`super_admin`, `moderator`, `support`; denied for `analyst`, students, `anon`). Clamps `pageSize` to `1..50`. Returns authorized seller fields only (`id`, `full_name`, `governorate`, `account_status`).
  2. `public.admin_get_listing_detail(p_listing_id)` — requires **`listings.read`**. Returns full listing details, ordered `listing_images` (`storage_path`, `position`), authorized seller summary, linked reports/transactions counts, and `moderation_history` from `public.admin_audit_logs` (`entity_type = 'listing'`).
  3. `public.admin_moderate_listing(p_listing_id, p_new_status, p_reason, p_expected_updated_at)` — requires **`listings.moderate`** (`super_admin`, `moderator` ONLY; **`support` and `analyst` denied**):
     - Supports non-destructive moderation (`rejected` to hide, `archived` to archive, `active` to restore — **NO permanent `DELETE`**).
     - Acquires row lock (`SELECT ... FOR UPDATE`), checks optimistic concurrency (`p_expected_updated_at` → raises `40001 CONCURRENT_MODIFICATION` on stale edits), blocks restoring `sold`/`completed` listings to `active`, and writes an atomic audit log (`listing.reject`, `listing.archive`, `listing.restore`) via `private.write_admin_audit_log(...)`.
- **Storage Security:** `buildListingImageUrl()` builds direct per-object URLs strictly from verified `listing_images.storage_path` values, blocks `..` / `\\` / `://` traversal, and **never** browses or lists the `listing-images` Storage bucket.
- **Live Types Updated:** `admin-dashboard/src/lib/supabase/database.types.ts` regenerated (`31,102` bytes).

---

## 2. Independent Feature Architecture (`admin-dashboard/src/features/listings/`)

- `types/listing.types.ts` — Domain types (`AdminListingListItem`, `AdminListingDetail`, `ListingImageItem`, `ListingModerationEvent`, `PaginatedListingsResult`, `ModeratedListingResult`).
- `schemas/listing-moderation.schema.ts` — `normalizeListingListFilters`, `isValidListingUuid`, `isListingStatus`, `moderateListingSchema` (Zod).
- `utils/listing-helpers.ts` — Arabic status/mode/condition/action labels, EGP formatting, and safe `buildListingImageUrl`.
- `repositories/listings.repository.ts` — Server-only repository calling `admin_list_listings`, `admin_get_listing_detail`, `admin_moderate_listing`, and category filter options (zero `any`, maps `40001` conflict to clear Arabic message).
- `services/listings.service.ts` — `listAdminListings` (`listings.read`), `getAdminListingDetail` (`listings.read`), `moderateAdminListing` (`listings.moderate`).
- `actions/listings.actions.ts` — `moderateListingAction` Server Action with cache revalidation (`/listings`, `/listings/[id]`, `/`).
- `hooks/use-listings-filters.ts` — Debounced URL-synced search, category, status, and pagination hook.
- `components/` — `listings-table.tsx`, `listing-image-gallery.tsx` (with broken-image fallback), `listing-moderation-panel.tsx` (reason + `ConfirmDialog` + `expectedUpdatedAt`), `listing-detail-view.tsx`.
- Routes enabled: `/listings` (`src/app/(dashboard)/listings/page.tsx`), `/listings/[id]` (`src/app/(dashboard)/listings/[id]/page.tsx`), and `listings` activated in `src/config/navigation.ts`.

---

## 3. Verification & Test Results

### 3.1 Live PostgreSQL Tests (`BEGIN; ... ROLLBACK;` on `crlskecxfavjcywlqspl`)
- **Result:** **`ALL_LIVE_POSTGRES_LISTINGS_TESTS_PASSED`**
- Verified `anon`, student, and `analyst` denied (`42501`) on listings RPCs.
- Verified `support` allowed search/category/status filter & detail (`listings.read`) with zero seller `email` or `school_name` in output, and **denied** (`42501`) on `admin_moderate_listing`.
- Verified `moderator` `reject → archive → restore` flow produces `3` audited history entries in `admin_get_listing_detail`.
- Verified stale `p_expected_updated_at` raises `40001` (`CONCURRENT_MODIFICATION`), and restoring a `sold` listing raises `22023` (`INVALID_TRANSITION`).
- **Supabase Security Advisor:** `0` errors, `0` `anon` findings, `0` `search_path` warnings.

### 3.2 Next.js Build, Static Analysis & Automated Test Suites (`admin-dashboard/`)

| Check | Command | Result |
| --- | --- | --- |
| Prettier Formatting | `npm run format:check` | **PASS** |
| TypeScript Strict Mode | `npm run typecheck` | **PASS** (`0` errors) |
| ESLint | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| Production Build | `npm run build` | **PASS** (`/`, `/login`, `/users`, `/users/[id]`, `/listings`, `/listings/[id]`) |
| Listings Module Suite | `node scripts/test-listings-module.mjs` | **PASS (3/3)** — Search/category/status/pagination, image URL safety + traversal rejection, invalid IDs, empty results, unauthorized moderation, concurrent conflict `40001`, valid moderation |
| Users Module Regression | `node scripts/test-users-module.mjs` | **PASS (4/4)** |
| Overview Analytics Regression | `node scripts/test-overview-analytics.mjs` | **PASS (4/4)** |
| UI Foundation Audit | `node scripts/test-ui-foundation.mjs` | **PASS (5/5)** |
| RBAC Regression Suite | `node scripts/test-admin-rbac.mjs` | **PASS (4/4)** |
| Auth Regression Suite | `node scripts/test-admin-auth.mjs` | **PASS (5/5)** |
| Supabase Integration Suite | `node scripts/test-supabase-integration.mjs` | **PASS (8/8)** — 21 client JS chunks scanned, 0 secrets leaked |
| UI & Page Isolation | Static scan of `listings/components` & `app/(dashboard)/listings` | **PASS** — 0 direct Supabase imports |
