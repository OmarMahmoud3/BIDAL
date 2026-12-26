# BIDAL Admin Dashboard — Task 12: Admin Notifications Management Report

**Date:** 2026-12-26  
**Status:** Completed & Verified  
**Supabase Project:** `crlskecxfavjcywlqspl` (`eu-west-1`)  
**Scope:** Administrative notifications composer, safe audience targeting & preview, reusable templates, campaign history & delivery/error reporting, rate limiting, idempotency deduplication, and atomic audit logging.

---

## 1. Security Audit of Existing Notification Infrastructure

Before designing the admin notifications module, we audited `supabase/functions/send-push-notification/index.ts` and `supabase/migrations/20261225012000_add_notifications_and_push_tokens.sql`:

| Dimension | Finding | Architectural Decision |
| --- | --- | --- |
| **Authentication** | Edge Function verifies caller JWT via `auth.getUser()` (good). | Preserved untouched for mobile app. |
| **Authorization** | Edge Function only accepts student-triggered events (`message`, `transaction`, `listing_status`). Does **not** verify `notifications.send` or support `admin_notice`. | Do **not** invoke the student Edge Function from the browser or bypass RBAC. Queue `admin_notice` rows atomically through `SECURITY DEFINER` PostgreSQL RPCs enforcing `notifications.send`. |
| **CORS** | Edge Function uses wildcard `Access-Control-Allow-Origin: *`. | Admin Dashboard never calls the Edge Function from the browser; all admin operations run server-side via Next.js Server Actions + authenticated SSR Supabase client. |
| **Rate Limiting & Deduplication** | Edge Function has no rate limiting or idempotency key and caps pending fetch at `.limit(5)`. | Enforced strictly in PostgreSQL: `idempotency_key` (`UNIQUE`) deduplicates retries/double-clicks, and a 15-minute sliding window enforces **10 campaigns / 15 min / admin**. |
| **Provider Credentials** | Expo Push / FCM secrets remain strictly server-side; zero secrets exposed in `admin-dashboard`. | Verified clean (`test-supabase-integration.mjs` + `next build`). |
| **Mobile Compatibility** | `public.notifications` already supports `type = 'admin_notice'`, `push_status` (`pending`/`sent`/`skipped`/`failed`), `push_error`, and `notification_preferences.admin_notices_enabled`. | 100% additive integration — `mobile-app/` and `send-push-notification` were **not modified**. |

---

## 2. Database Migration & Security Controls

Applied additive migration: [`20261226164000_add_admin_notifications_support.sql`](../supabase/migrations/20261226164000_add_admin_notifications_support.sql).

### 2.1 Table: `public.admin_notification_campaigns`
- RLS enabled (`REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`; `GRANT SELECT` only to `authenticated` with policy `private.current_user_has_admin_permission('notifications.send')`).
- Zero direct client `INSERT`/`UPDATE`/`DELETE` grants — all mutations go through `admin_send_notification_campaign`.
- Constraints:
  - `uq_admin_notification_campaigns_idempotency` (`UNIQUE(idempotency_key)`, length `8..80`)
  - `title` length `1..120`, `body` length `1..240`
  - `audience_type` strictly validated (`single_user`, `governorate`, `all_active_users`) with mutually exclusive target column checks.

### 2.2 Hardened PostgreSQL RPCs (`SECURITY DEFINER`, `SET search_path = ''`)
1. `public.admin_preview_notification_audience(p_audience_type, p_target_user_id, p_target_governorate)`:
   - Requires `notifications.send`.
   - Returns counts only (`total_matching`, `eligible_count`, `opted_out_count`, `max_allowed: 5000`) — **zero PII** (no names, emails, or phone numbers).
   - Excludes suspended/non-active accounts and separates opted-out users (`admin_notices_enabled = false`).
2. `public.admin_send_notification_campaign(...)`:
   - Requires `notifications.send`.
   - **Mass broadcast restriction:** `all_active_users` is restricted exclusively to `super_admin` (`42501 MASS_BROADCAST_FORBIDDEN`).
   - **Idempotency deduplication:** Repeated calls with the same `p_idempotency_key` return `deduplicated: true` with the existing `campaign_id` without creating duplicate notifications.
   - **Rate limiting:** Enforces maximum **10 campaigns per admin per 15 minutes** (`P0001 RATE_LIMIT_EXCEEDED`).
   - **Audience size bounds:** Rejects empty audiences (`22023 EMPTY_AUDIENCE`) and audiences above `5000` (`22023 AUDIENCE_LIMIT_EXCEEDED`).
   - **Preference respect:** Targets only `account_status = 'active'` and `COALESCE(admin_notices_enabled, true) = true`.
   - **Atomic audit log:** Calls `private.write_admin_audit_log('notification.admin_notice', 'notification_campaign', v_campaign_id, ...)` in the same transaction.
3. `public.admin_list_notification_campaigns(p_page, p_page_size)` & `public.admin_get_notification_campaign_detail(p_campaign_id)`:
   - Require `notifications.send`, clamp pagination (`1..50`), and aggregate real-time delivery breakdown (`total`, `pending`, `sent`, `skipped`, `failed`, `read`, `error_breakdown`).

---

## 3. Admin Dashboard Implementation

Feature module created under `admin-dashboard/src/features/notifications/` with strict layer separation:

- **Types:** `types/notification.types.ts`
- **Templates:** `templates/notification-templates.ts` (`custom`, `maintenance_notice`, `policy_reminder`, `safety_alert`, `account_update` + verified Egyptian governorates list)
- **Validation:** `schemas/notification.schema.ts` (Zod schemas, UUID validator, pagination clamping)
- **Repository:** `repositories/notifications.repository.ts` (typed RPC wrappers + Arabic error mapping for `RATE_LIMIT_EXCEEDED`, `MASS_BROADCAST_FORBIDDEN`, `EMPTY_AUDIENCE`, `AUDIENCE_LIMIT_EXCEEDED`)
- **Service:** `services/notifications.service.ts` (server-side `requirePermission("notifications.send")` + `super_admin` check for `all_active_users`)
- **Server Actions:** `actions/notifications.actions.ts` (`previewNotificationAudienceAction`, `sendNotificationCampaignAction` with `revalidatePath`)
- **UI Components:**
  - `components/notification-composer.tsx` (`"use client"`): template picker, audience targeting (hiding `all_active_users` for non-Super Admins), zero-PII audience preview, live Arabic RTL message preview, mandatory `ConfirmDialog`, per-draft `idempotencyKey` rotation, and delivery/dedup/error feedback.
  - `components/campaigns-history-table.tsx` (`"use client"`): paginated `DataTable` showing audience, recipient count, live delivery badges, and detail links.
  - `components/campaign-detail-view.tsx` (Server Component): 6 delivery `StatCard`s, message preview, targeting metadata, and aggregated error breakdown.
- **Routes & Navigation:**
  - `src/app/(dashboard)/notifications/page.tsx`
  - `src/app/(dashboard)/notifications/[id]/page.tsx`
  - Enabled `notifications` (`ready: true`) in `src/config/navigation.ts`
  - Updated `src/components/layout/notifications-entry.tsx` to link directly to `/notifications` (zero fabricated notifications).

---

## 4. Controlled Verification & Test Results

> **Production Safety Guarantee:** Zero notifications were sent to real users during testing. All database tests ran inside a rolled-back transaction (`BEGIN; ... ROLLBACK;`) targeting synthetic users in a synthetic governorate (`__TEST_GOV_TASK12__`).

| Verification Suite | Result | Details |
| --- | --- | --- |
| **Controlled PostgreSQL DB Tests** (`BEGIN; ... ROLLBACK;`) | **PASS (10/10)** | Verified: student denied (`42501`), analyst denied (`42501`), support preview counts (active/opted-out/suspended), support denied `all_active_users` (`MASS_BROADCAST_FORBIDDEN`), empty audience rejected (`22023`), governorate send, idempotency deduplication, atomic `notification.admin_notice` audit log, campaign list/detail delivery stats, 11th send blocked by `RATE_LIMIT_EXCEEDED` (`P0001`), and `anon` zero grants. |
| **Supabase Security Advisor** | **PASS (0 lints)** | Zero warnings or errors after migration. |
| **Notifications Module Unit Suite** (`scripts/test-notifications-module.mjs`) | **PASS (9/9)** | Templates bounds, Zod preview/send validation, pagination clamping, UUID checks, RPC mapping, deduplication, rate-limit & mass-broadcast error translation, zero direct Supabase imports & zero inline styles in UI components. |
| **All 9 Existing Admin Suites** | **PASS (9/9)** | `test-supabase-integration`, `test-admin-auth`, `test-admin-rbac`, `test-ui-foundation`, `test-overview-analytics`, `test-users-module`, `test-listings-module`, `test-reports-module`, `test-transactions-module`. |
| **Prettier (`format:check`)** | **PASS** | All files compliant. |
| **TypeScript (`tsc --noEmit`)** | **PASS** | 0 errors. |
| **ESLint (`npm run lint`)** | **PASS** | 0 errors, 0 warnings. |
| **Production Build (`next build`)** | **PASS** | Compiled cleanly; `/notifications` and `/notifications/[id]` registered as dynamic routes. |

---

## 5. Rollback Plan

If rollback is ever required:
```sql
DROP FUNCTION IF EXISTS public.admin_get_notification_campaign_detail(uuid);
DROP FUNCTION IF EXISTS public.admin_list_notification_campaigns(integer, integer);
DROP FUNCTION IF EXISTS public.admin_send_notification_campaign(text, text, text, text, uuid, text, text);
DROP FUNCTION IF EXISTS public.admin_preview_notification_audience(text, uuid, text);
DROP TABLE IF EXISTS public.admin_notification_campaigns;
```
No existing mobile tables, RLS policies, or Edge Functions are affected by rolling back.
