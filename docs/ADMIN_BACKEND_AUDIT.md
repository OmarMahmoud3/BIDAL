# BIDAL — Supabase Backend Discovery & Security Audit (`Task 1`)

**Date:** 2026-12-26  
**Mode:** Strictly Read-Only Audit (zero schema, RLS, Storage, Auth, Edge Function, or mobile app changes executed)  
**Verified Live Target:** Supabase Project `crlskecxfavjcywlqspl` (`https://crlskecxfavjcywlqspl.supabase.co`, Region `eu-west-1`, PostgreSQL `17.12`)  
**Applied Migrations Verified:** `16` live migrations (`20261224182053` through `20261225114344`), matching `16` local SQL files in `supabase/migrations/`.

---

## 1. Verified Schema Inventory (`public` & `private`)

Total verified objects in `public`: **14 tables** (all with `rls_enabled = true`, `rls_forced = false`), **1 view** (`seller_rating_summaries` with `security_invoker = true`), **130 columns**, **105 constraints**, **54 indexes**, **18 `public` triggers**, **13 `public` functions**, and **5 `private` functions**.

### 1.1 Tables & View Summary

| Object | Kind | RLS Enabled | Columns | Key Columns & Notable Constraints |
|---|---|---|---:|---|
| `public.profiles` | Table | `true` | 11 | `id` (PK, FK → `auth.users(id)` CASCADE), `full_name!`, `governorate?`, `city?`, `avatar_url?`, `bio?`, `education_stage?`, `grade_level?`, `school_name?`, `created_at!`, `updated_at!` |
| `public.categories` | Table | `true` | 11 | `id` (PK), `slug!` (UNIQUE), `name_ar!`, `name_en!`, `sort_order!`, `is_active!`, `parent_id?` (FK → `categories(id)` SET NULL), `icon_name?`, `image_url?`, `description_ar?`, `created_at!` |
| `public.listings` | Table | `true` | 20 | `id` (PK), `owner_id!` (FK → `profiles`), `category_id!` (FK → `categories` RESTRICT), `title!`, `description!`, `listing_mode!` (`sale`/`exchange`/`free`), `price_egp?`, `currency!`, `exchange_preferences?`, `item_condition!` (`new`/`like_new`/`very_good`/`good`/`acceptable`), `subject?`, `grade_level?`, `university?`, `faculty?`, `course_name?`, `governorate!`, `city?`, `status!` (`draft`/`active`/`paused`/`reserved`/`sold`/`completed`/`archived`/`rejected`), `created_at!`, `updated_at!` |
| `public.listing_images` | Table | `true` | 6 | `id` (PK), `listing_id!` (FK → `listings` CASCADE), `owner_id!` (FK → `profiles` CASCADE), `storage_path!`, `position!` (UNIQUE `(listing_id, position)`), `created_at!` |
| `public.favorites` | Table | `true` | 3 | Composite PK `(user_id, listing_id)`, FKs → `profiles` & `listings` (CASCADE), `created_at!` |
| `public.conversations` | Table | `true` | 7 | `id` (PK), `listing_id!` (FK → `listings` CASCADE), `buyer_id!` (FK → `profiles` CASCADE), `seller_id!` (FK → `profiles` CASCADE), `last_message_at!`, `created_at!`, `updated_at!`. Immutable fields enforced by trigger. |
| `public.messages` | Table | `true` | 6 | `id` (PK), `conversation_id!` (FK → `conversations` CASCADE), `sender_id!` (FK → `profiles` CASCADE), `body!`, `read_at?`, `created_at!`. Rate-limit & immutability triggers active. |
| `public.reports` | Table | `true` | 9 | `id` (PK), `reporter_id!` (FK → `profiles` CASCADE), `target_listing_id?` (SET NULL), `target_user_id?` (SET NULL), `target_conversation_id?` (SET NULL), `reason!`, `details?`, `status!` (default `'open'`), `created_at!`. Rate-limit trigger active. |
| `public.user_blocks` | Table | `true` | 3 | Composite PK `(blocker_id, blocked_id)`, `blocker_id <> blocked_id`, FKs → `profiles` (CASCADE), `created_at!` |
| `public.transactions` | Table | `true` | 14 | `id` (PK), `listing_id!`, `conversation_id!`, `seller_id!`, `buyer_id!`, `transaction_type!`, `status!` (`pending_buyer_confirmation`/`completed`/`cancelled`), `seller_confirmed_at!`, `buyer_confirmed_at?`, `completed_at?`, `cancelled_by?`, `cancelled_at?`, `created_at!`, `updated_at!`. Partial unique index `idx_transactions_one_open_or_completed_per_listing`. |
| `public.seller_ratings` | Table | `true` | 9 | `id` (PK), `transaction_id!` (UNIQUE, FK → `transactions`), `listing_id!` (FK RESTRICT), `seller_id!` (FK RESTRICT), `rater_id!` (FK RESTRICT), `rating!` (`int2`, 1..5), `comment?`, `created_at!`, `updated_at!`. |
| `public.seller_rating_summaries` | View (`security_invoker=true`) | N/A (View) | 3 | `seller_id`, `ratings_count` (`int4`), `average_rating` (`float8`, rounded to 1 decimal) aggregated from `public.seller_ratings`. |
| `public.notifications` | Table | `true` | 12 | `id` (PK), `recipient_id!` (FK → `profiles` CASCADE), `type!`, `title!`, `body!`, `data!` (`jsonb`), `source_entity_id?`, `is_read!`, `read_at?`, `push_status!`, `push_error?`, `created_at!`. |
| `public.notification_preferences` | Table | `true` | 7 | `user_id` (PK, FK → `profiles` CASCADE), `push_enabled!`, `new_message_enabled!`, `listing_updates_enabled!`, `listing_status_enabled!`, `admin_notices_enabled!`, `updated_at!`. |
| `public.push_tokens` | Table | `true` | 9 | `id` (PK), `user_id!` (FK → `profiles` CASCADE), `expo_push_token!`, `platform!`, `device_name?`, `is_active!`, `last_used_at!`, `created_at!`, `updated_at!`. UNIQUE `(user_id, expo_push_token)`. |

> **Schema Note:** `listings` still contains legacy nullable university columns (`university`, `faculty`, `course_name`) alongside active school-oriented columns (`subject`, `grade_level`). `profiles` contains optional `school_name` alongside `education_stage` and `grade_level`.

---

## 2. Entity Relationship Map

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "id"
  PROFILES ||--o{ LISTINGS : "owner_id"
  CATEGORIES ||--o{ CATEGORIES : "parent_id"
  CATEGORIES ||--o{ LISTINGS : "category_id"
  LISTINGS ||--o{ LISTING_IMAGES : "listing_id"
  PROFILES ||--o{ FAVORITES : "user_id"
  LISTINGS ||--o{ FAVORITES : "listing_id"
  LISTINGS ||--o{ CONVERSATIONS : "listing_id"
  PROFILES ||--o{ CONVERSATIONS : "buyer_id / seller_id"
  CONVERSATIONS ||--o{ MESSAGES : "conversation_id"
  CONVERSATIONS ||--o{ TRANSACTIONS : "conversation_id"
  LISTINGS ||--o{ TRANSACTIONS : "listing_id"
  TRANSACTIONS ||--o| SELLER_RATINGS : "transaction_id"
  PROFILES ||--o{ REPORTS : "reporter_id / target_user_id"
  LISTINGS ||--o{ REPORTS : "target_listing_id"
  CONVERSATIONS ||--o{ REPORTS : "target_conversation_id"
  PROFILES ||--o{ USER_BLOCKS : "blocker_id / blocked_id"
  PROFILES ||--o{ NOTIFICATIONS : "recipient_id"
  PROFILES ||--|| NOTIFICATION_PREFERENCES : "user_id"
  PROFILES ||--o{ PUSH_TOKENS : "user_id"
```

---

## 3. Live RLS Policies & Permission Matrix

Total live policies: **49** (`41` on `public`, `8` on `storage.objects`).

| Table / View | `anon` Data Privileges | `authenticated` Data Privileges | RLS Scope Summary |
|---|---|---|---|
| `categories` | `SELECT` | `SELECT` | `is_active = true` only. No client `INSERT`/`UPDATE`/`DELETE`. |
| `profiles` | None (`SELECT` revoked) | `SELECT`, `INSERT`, `UPDATE` | `SELECT`: `USING (true)` for any authenticated user; `INSERT`/`UPDATE`: `id = auth.uid()`. |
| `listings` | None (`SELECT` revoked) | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`: own listings OR (`status = 'active'` AND not mutually blocked); `INSERT`/`UPDATE`/`DELETE`: `owner_id = auth.uid()` (+ active category check). |
| `listing_images` | None (`SELECT` revoked) | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT`: own images OR parent listing `status = 'active'`; writes: `owner_id = auth.uid()` & owns parent listing. |
| `favorites` | None | `SELECT`, `INSERT`, `DELETE` | Strictly `user_id = auth.uid()` (`INSERT` requires active listing). |
| `conversations` | None | `SELECT`, `INSERT`, `UPDATE` | Strictly buyer or seller AND not mutually blocked (`INSERT` requires `buyer_id = auth.uid()`, `buyer_id <> seller_id`, active listing owned by `seller_id`). |
| `messages` | None | `SELECT`, `INSERT`, `UPDATE` | Strictly conversation participants AND not blocked (`INSERT`: `sender_id = auth.uid()`; `UPDATE`: recipient read receipt only, `sender_id <> auth.uid()`). |
| `reports` | None | `SELECT`, `INSERT` | `SELECT`: `reporter_id = auth.uid()` only; `INSERT`: `status = 'open'`, no self-report, conversation membership verified. **No `UPDATE`/`DELETE` for clients.** |
| `user_blocks` | None | `SELECT`, `INSERT`, `DELETE` | Strictly `blocker_id = auth.uid()`, `blocker_id <> blocked_id`. |
| `transactions` | None | `SELECT`, `INSERT`, `UPDATE` | Strictly seller or buyer (`INSERT`: seller initiates `'pending_buyer_confirmation'`; `UPDATE`: only transitions from pending to `'completed'` or `'cancelled'`, enforced by triggers). |
| `seller_ratings` | None | `SELECT`, `INSERT`, `UPDATE` | `SELECT`: `USING (true)` for authenticated; `INSERT`: buyer of completed transaction; `UPDATE`: `rater_id = auth.uid()`. |
| `seller_rating_summaries` | None (`SELECT` revoked) | `SELECT` | View with `security_invoker = true` (inherits `seller_ratings` RLS). |
| `notifications` | None | `SELECT`, `UPDATE` | `recipient_id = auth.uid()` only (`UPDATE` restricted to read-marking by trigger `enforce_notification_update_rules`). No client `INSERT`/`DELETE`. |
| `notification_preferences` | None | `SELECT`, `INSERT`, `UPDATE` | `user_id = auth.uid()` only. |
| `push_tokens` | None | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `user_id = auth.uid()` only. |

### Storage Buckets & Policies
- `avatars`: `public = true`, `file_size_limit = 2,097,152` (2 MB), MIME `image/jpeg`, `image/png`, `image/webp`.
- `listing-images`: `public = true`, `file_size_limit = 5,242,880` (5 MB), MIME `image/jpeg`, `image/png`, `image/webp`.
- `storage.objects` policies (8 total):
  - `SELECT` granted to `{anon, authenticated}` for `bucket_id = 'avatars'` and `bucket_id = 'listing-images'`.
  - `INSERT`, `UPDATE`, `DELETE` restricted to `{authenticated}` inside own folder `(storage.foldername(name))[1] = auth.uid()::text`.

### Realtime & Edge Functions
- **Realtime Publication (`supabase_realtime`):** `public.conversations`, `public.messages`.
- **Edge Functions (`1` active):** `send-push-notification` (`status: ACTIVE`, `version: 1`, `verify_jwt: true`). Authenticates caller JWT, verifies caller ownership/participation on `message` / `transaction` / `listing_status`, reads pending `notifications`, checks `notification_preferences` & `push_tokens`, dispatches to Expo Push API, and deactivates `DeviceNotRegistered` tokens. **Does not currently support dispatching `admin_notice` events from an admin dashboard.**

---

## 4. Existing Backend Capabilities vs. Missing Admin Capabilities

### Existing Capabilities (Verified)
- Strong student-facing marketplace domain: profiles, hierarchical categories, listings, listing images, favorites, Realtime chat, mutual transaction confirmation, verified seller ratings, user blocks, user reports (with rate limiting), and server-triggered push notifications (`private.notify_on_*`).
- Strict immutability & workflow enforcement triggers across `listings`, `conversations`, `messages`, `transactions`, `seller_ratings`, `reports`, and `notifications`.

### Missing Capabilities Required for Admin Dashboard
1. **No Admin Identity / RBAC Model:** Zero admin tables (`admin_users` / `user_roles`), zero role enum (`super_admin`, `moderator`, `support`), and zero admin RLS policies exist.
2. **No Audit Log Table:** No `admin_audit_logs` table exists to record who performed moderation, account suspension, listing rejection, or category edits, when, and why.
3. **No User Moderation State on `profiles`:** `profiles` lacks account status fields (e.g., `account_status`: `active` / `suspended` / `banned`, `suspended_at`, `suspension_reason`) for administrative enforcement.
4. **No Report Triage Metadata:** `reports` has `status` (`open`), `reason`, `details`, `created_at`, but lacks `reviewed_by`, `reviewed_at`, `resolution_note`, and an admin update pathway.
5. **No Category Management Write Path:** `categories` is read-only for `authenticated` and `anon`; no admin write policy or RPC exists.
6. **No Admin Notice Dispatch Pathway:** `notifications` supports `type = 'admin_notice'` and `notification_preferences.admin_notices_enabled`, but neither an admin insert RPC nor an `admin_notice` branch in `send-push-notification` exists yet.
7. **No Admin Analytics Views/RPCs:** No server-side aggregation views/RPCs exist for overview KPIs, report queues, or time-series charts.

---

## 5. Security Audit Findings (Read-Only — Not Modified)

| ID | Severity | Finding & Verified Evidence |
|---|---|---|
| **SEC-01** | **High** | **No Server-Side Admin RBAC or Audit Trail Exists Yet:** Any future dashboard route must NOT treat a standard authenticated Supabase user as an admin. A dedicated server-enforced RBAC table + `private.is_admin()` helper + audit log table is mandatory before exposing any admin operations. |
| **SEC-02** | **Medium** | **RLS Policy Self-Comparison Bug in `seller_ratings_insert_buyer`:** Live `pg_policies` shows `AND (t.seller_id = t.seller_id) AND (t.listing_id = t.listing_id)` instead of comparing `t.seller_id = seller_ratings.seller_id` and `t.listing_id = seller_ratings.listing_id`. Currently mitigated in depth by `BEFORE INSERT` trigger `enforce_seller_rating_insert_rules`, but the RLS `WITH CHECK` itself should be corrected in a future migration. |
| **SEC-03** | **Medium** | **Public `profiles` SELECT Exposes Optional `school_name` to Any Authenticated User:** `profiles_select_public` allows `USING (true)` on all columns for `{authenticated}`, including `school_name` (sensitive for minor/school students). Mobile UI avoids selecting `school_name` publicly, but PostgREST allows any signed-in student to query it directly. |
| **SEC-04** | **Medium** | **Storage Bucket Listing Exposure (`storage.objects` `SELECT` for `anon`/`authenticated`):** Both `avatars_bucket_public_read` and `listing_images_bucket_public_read` grant `SELECT` on `storage.objects` to `{anon, authenticated}` with only `bucket_id = ...`. While public CDN URLs work via `buckets.public = true`, `SELECT` on `storage.objects` also permits anonymous enumeration of object filenames/user UUID folder prefixes via the Storage list API. |
| **SEC-05** | **Medium** | **Supabase Security Advisor — Leaked Password Protection Disabled:** Auth advisor warns that HaveIBeenPwned leaked-password checks are disabled (`auth_leaked_password_protection`). |
| **SEC-06** | **Low** | **Supabase Security Advisor — `public.rls_auto_enable()` Callable by `anon` & `authenticated` (`0028`/`0029`):** Event trigger function (`SECURITY DEFINER`) remains executable via `/rest/v1/rpc/rls_auto_enable` (previously deferred by user for separate review). |
| **SEC-07** | **Low** | **Residual Non-DML Grants (`REFERENCES`, `TRIGGER`, `TRUNCATE`) to `anon` on 9 Legacy Tables:** `information_schema.role_table_grants` shows `anon` still holds `REFERENCES, TRIGGER, TRUNCATE` on `categories`, `conversations`, `favorites`, `listing_images`, `listings`, `messages`, `profiles`, `reports`, `user_blocks`, and `seller_rating_summaries`. While `anon` cannot practically abuse these over PostgREST without table ownership, revoking `ALL` from `anon` (keeping only `SELECT` on `categories`) improves least-privilege hygiene. |
| **SEC-08** | **Low (Privacy Governance)** | **Private Messages & Conversations Risk:** `conversations` and `messages` contain private student-to-student communications. The admin dashboard must **NOT** expose private message contents by default; only report metadata (`reason`, `details`, `target_conversation_id`, participant IDs) should be shown unless a separately approved moderation policy with strict audit logging is introduced. |
| **PERF-01** | **Low (Advisory)** | **Performance Advisor Notices:** `14` RLS policies use bare `auth.uid()` instead of `(select auth.uid())` (`auth_rls_initplan`), `2` unindexed foreign keys, and `11` unused indexes (expected on a low-traffic pre-launch database). |

---

## 6. Recommended Admin Dashboard Data Access Strategy

1. **Zero `service_role` in Browser, Zero Ad-Hoc Bypass:**
   - Authenticate admins using standard Supabase Auth cookie sessions (`@supabase/ssr`) via `src/lib/supabase/server.ts` and `src/proxy.ts`.
   - Enforce admin authorization in PostgreSQL via a dedicated `private.is_admin(uid uuid)` / `public.admin_users` table (never client-editable `user_metadata`!), verified both in Next.js Server Components / Route Handlers **and** in PostgreSQL RLS / `SECURITY DEFINER` admin RPCs.
2. **Repository Pattern in `admin-dashboard/src/features/[feature]/repositories/`:**
   - All admin reads/writes go through typed repositories on the server using the authenticated admin's Supabase server client (preserving RLS & audit accountability).
   - Sensitive admin actions (reject listing, resolve report, suspend user, send admin notice, edit category) should execute via audited PostgreSQL RPCs or server Route Handlers that write an immutable row to `admin_audit_logs` atomically.
3. **Strict Privacy Defaults:**
   - Never expose `messages.body` or `auth.users` raw secrets in default dashboard tables.
   - Mask/limit PII (`school_name`, push tokens) to strictly necessary moderation views.

---

## 7. Required Future Migrations (Not Executed in Task 1)

When approved in subsequent tasks, the following additive migrations will be needed:

1. **Migration A (Admin RBAC & Audit Logs — Task 2):**
   - `public.admin_users` (`user_id` PK FK → `auth.users`, `role` check `'super_admin' | 'moderator' | 'support'`, `is_active`, `created_at`, `created_by`), strictly locked down (no client writes).
   - `private.is_active_admin(uid uuid)` / `private.has_admin_role(uid uuid, allowed_roles text[])`.
   - `public.admin_audit_logs` (append-only immutable audit log table with actor, action, entity_type, entity_id, metadata, created_at).
2. **Migration B (Moderation & Report Triage Extensions — Future Tasks):**
   - Add `reviewed_by`, `reviewed_at`, `resolution_note` to `public.reports` + admin `SELECT`/`UPDATE` policies.
   - Add account moderation columns (`account_status`, `suspended_at`, `suspension_reason`) to `public.profiles` + enforcement in RLS where appropriate.
   - Admin write policies / audited RPCs for `categories`, `listings` (status moderation: `rejected`/`archived`), and `notifications` (`admin_notice`).
3. **Migration C (Security Hygiene — Separate Approval):**
   - Fix `seller_ratings_insert_buyer` self-comparison (`SEC-02`), revoke residual `anon` grants (`SEC-07`), address `profiles.school_name` exposure (`SEC-03`), and optimize `auth_rls_initplan` policies (`PERF-01`).

---

## 8. Uncertainties & Limitations

- **Supabase Auth Dashboard Settings:** Auth SMTP configuration, OAuth client configuration, and email templates are managed outside PostgreSQL tables and were not directly inspectable via SQL; only Auth Advisor status (`auth_leaked_password_protection` disabled) was verified live.
- **`service_role` Runtime Grants:** `information_schema.role_table_grants` showed `REFERENCES, TRIGGER, TRUNCATE` for `service_role` on `public` tables; in Supabase, `service_role` inherits table access via role membership/default privileges, and `send-push-notification` already uses `service_role`. Any new admin RPC/query path should still be verified explicitly with live tests when implemented.
- **No Writes Performed:** Per strict Task 1 rules, zero database, Storage, Auth, Edge Function, or mobile app modifications were made.
