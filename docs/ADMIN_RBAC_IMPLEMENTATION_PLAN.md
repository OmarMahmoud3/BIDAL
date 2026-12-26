# BIDAL Admin Dashboard — Corrected RBAC Implementation Plan (`Phase A.2`)

**Date:** 2026-12-26  
**Status:** Design & Pre-Implementation Specification ONLY — **NOT EXECUTED** (awaiting explicit approval)  
**Target Project:** Supabase `crlskecxfavjcywlqspl` (`eu-west-1`, PostgreSQL `17.12`) & `admin-dashboard/` (Next.js `16.5.3`)  
**Supersedes:** Initial Task 5 Phase A summary  

---

## 1. Corrected Database Schema

Zero modifications are made to existing mobile tables (`profiles`, `listings`, `reports`, `conversations`, `messages`, etc.), `public.rls_auto_enable()`, or `ensure_rls`.

### 1.1 `public.admin_users`

| Column | Type | Nullability / Default | Constraints |
| --- | --- | --- | --- |
| `user_id` | `uuid` | `NOT NULL` | `CONSTRAINT pk_admin_users PRIMARY KEY`, `CONSTRAINT fk_admin_users_user_id FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT` |
| `role` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_users_role CHECK (role IN ('super_admin', 'moderator', 'support', 'analyst'))` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` | — |
| `created_by` | `uuid` | `NULL` | `CONSTRAINT fk_admin_users_created_by FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | — |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Maintained by `BEFORE UPDATE` trigger `trg_admin_users_set_updated_at` |
| `deactivated_at` | `timestamptz` | `NULL` | `CONSTRAINT chk_admin_users_deactivated_consistency CHECK ((is_active = true AND deactivated_at IS NULL) OR (is_active = false AND deactivated_at IS NOT NULL))` |

- **Indexes:**
  - `idx_admin_users_role_active` on `public.admin_users (role, is_active)`
  - `idx_admin_users_active_super_admins` partial index on `public.admin_users (user_id) WHERE role = 'super_admin' AND is_active = true`

### 1.2 `public.admin_role_permissions`

| Column | Type | Nullability | Constraints |
| --- | --- | --- | --- |
| `role` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_role_permissions_role CHECK (role IN ('super_admin', 'moderator', 'support', 'analyst'))` |
| `permission` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_role_permissions_nonempty CHECK (char_length(trim(permission)) > 0)`, `CONSTRAINT chk_admin_role_permissions_no_private_messages CHECK (permission <> 'messages.read')` |
| — | — | — | `CONSTRAINT pk_admin_role_permissions PRIMARY KEY (role, permission)` |

### 1.3 `public.admin_audit_logs`

| Column | Type | Nullability / Default | Constraints |
| --- | --- | --- | --- |
| `id` | `uuid` | `NOT NULL DEFAULT gen_random_uuid()` | `CONSTRAINT pk_admin_audit_logs PRIMARY KEY` |
| `actor_id` | `uuid` | `NOT NULL` | `CONSTRAINT fk_admin_audit_logs_actor_id FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE RESTRICT` |
| `actor_role` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_audit_logs_actor_role CHECK (actor_role IN ('super_admin', 'moderator', 'support', 'analyst'))` |
| `action` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_audit_logs_action_format CHECK (action ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$')` |
| `entity_type` | `text` | `NOT NULL` | `CONSTRAINT chk_admin_audit_logs_entity_type CHECK (char_length(trim(entity_type)) BETWEEN 2 AND 64)` |
| `entity_id` | `uuid` | `NULL` | — |
| `reason` | `text` | `NULL` | `CONSTRAINT chk_admin_audit_logs_reason_len CHECK (reason IS NULL OR char_length(trim(reason)) BETWEEN 3 AND 500)` |
| `metadata` | `jsonb` | `NOT NULL DEFAULT '{}'::jsonb` | `CONSTRAINT chk_admin_audit_logs_metadata_object CHECK (jsonb_typeof(metadata) = 'object')` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | — |

- **Indexes:**
  - `idx_admin_audit_logs_created_at` on `public.admin_audit_logs (created_at DESC)`
  - `idx_admin_audit_logs_entity` on `public.admin_audit_logs (entity_type, entity_id)`
  - `idx_admin_audit_logs_actor_created` on `public.admin_audit_logs (actor_id, created_at DESC)`
- **Append-Only Triggers:**
  - `trg_admin_audit_logs_prevent_update_delete`: `BEFORE UPDATE OR DELETE ON public.admin_audit_logs FOR EACH ROW EXECUTE FUNCTION private.prevent_admin_audit_log_mutation();`
  - `trg_admin_audit_logs_prevent_truncate`: `BEFORE TRUNCATE ON public.admin_audit_logs FOR EACH STATEMENT EXECUTE FUNCTION private.prevent_admin_audit_log_mutation();`

---

## 2. Complete Verified Permission Matrix (18 Permissions + Explicit Private Chat Denial)

| # | Permission | `super_admin` | `moderator` | `support` | `analyst` | Justification / Scope |
|---:|---|:---:|:---:|:---:|:---:|---|
| 1 | `overview.read` | **Allow** | **Allow** | **Allow** | **Allow** | Aggregate dashboard KPIs |
| 2 | `analytics.read` | **Allow** | Deny | Deny | **Allow** | Time-series, category, and governorate trends |
| 3 | `users.read` | **Allow** | **Allow** | **Allow** | Deny | Paginated user roster & non-secret profile metadata |
| 4 | `users.suspend` | **Allow** | **Allow** | Deny | Deny | Suspend/unsuspend abusive accounts with mandatory reason |
| 5 | `listings.read` | **Allow** | **Allow** | **Allow** | Deny | View listings across all lifecycle states |
| 6 | `listings.moderate` | **Allow** | **Allow** | Deny | Deny | Reject/archive/restore moderated listings with reason |
| 7 | `categories.read` | **Allow** | **Allow** | **Allow** | **Allow** | View active and inactive categories |
| 8 | `categories.manage` | **Allow** | Deny | Deny | Deny | Create/edit/reorder/toggle categories |
| 9 | `reports.read` | **Allow** | **Allow** | **Allow** | Deny | Read report queue metadata (no private message bodies) |
| 10 | `reports.resolve` | **Allow** | **Allow** | Deny | Deny | Transition report status with resolution note |
| 11 | `transactions.read` | **Allow** | **Allow** | **Allow** | Deny | Read-only transaction status & timeline metadata |
| 12 | `ratings.read` | **Allow** | **Allow** | **Allow** | Deny | Read-only verified seller ratings & comments |
| 13 | `notifications.send` | **Allow** | **Allow** | **Allow** | Deny | Send bounded, audited `admin_notice` support/moderation notices |
| 14 | `admins.read` | **Allow** | Deny | Deny | Deny | Exclusive to `super_admin` |
| 15 | `admins.manage` | **Allow** | Deny | Deny | Deny | Exclusive to `super_admin` (self-modification blocked) |
| 16 | `audit_logs.read` | **Allow** | Deny | Deny | Deny | Exclusive to `super_admin` |
| 17 | `settings.read` | **Allow** | Deny | Deny | Deny | Platform operational settings (read) |
| 18 | `settings.manage` | **Allow** | Deny | Deny | Deny | Platform operational settings (write) |
| — | **`messages.read`** | **DENY** | **DENY** | **DENY** | **DENY** | **Explicitly forbidden by DB `CHECK` constraint and omitted from all roles** |

### Verification Invariants
- `admins.read`, `admins.manage`, and `audit_logs.read` are **strictly exclusive** to `super_admin`.
- `messages.read` is granted to **no role** and blocked by `chk_admin_role_permissions_no_private_messages`.
- `support` has read-only investigation + bounded `notifications.send` only; **zero** moderation writes (`users.suspend`, `listings.moderate`, `reports.resolve`) and **zero** admin/category/settings privileges.
- `analyst` has aggregate `overview.read`, `analytics.read`, and `categories.read` only; **zero** PII/user drill-down, **zero** moderation, and **zero** admin privileges.

---

## 3. Corrected RLS Policies & Exact Alignment

Every table enables RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) and revokes all default grants from `PUBLIC`, `anon`, and `authenticated` before granting strictly minimal `SELECT` privileges to `authenticated`.

| Table | `anon` Grants | `authenticated` Grants | RLS Policy Name | Policy Expression | Aligned Permission |
| --- | --- | --- | --- | --- | --- |
| `public.admin_users` | None | `SELECT` only | `admin_users_select_own` | `TO authenticated USING (user_id = (select auth.uid()) AND is_active = true)` | Self-check (active admin only) |
| `public.admin_users` | None | `SELECT` only | `admin_users_select_managers` | `TO authenticated USING (private.current_user_has_admin_permission('admins.read'))` | `admins.read` (`super_admin` only) |
| `public.admin_role_permissions` | None | `SELECT` only | `admin_role_permissions_select_active_admin` | `TO authenticated USING (private.current_user_is_active_admin())` | Any active admin (read-only reference) |
| `public.admin_audit_logs` | None | `SELECT` only | `admin_audit_logs_select_authorized` | `TO authenticated USING (private.current_user_has_admin_permission('audit_logs.read'))` | `audit_logs.read` (`super_admin` only) |

- **Zero `INSERT`, `UPDATE`, or `DELETE` grants or policies** exist for `anon` or `authenticated` on any of the three tables.
- All mutations to `public.admin_users` and `public.admin_audit_logs` flow exclusively through audited `SECURITY DEFINER` RPCs.

---

## 4. Corrected Function Specifications (`SECURITY DEFINER` & Triggers)

> **Important Schema Finding (from live migrations):** Migration `20261225005600` already executed `GRANT USAGE ON SCHEMA private TO authenticated` to support `private.is_blocked_between` in RLS policies. Although `private` is NOT exposed via PostgREST `/rest/v1/rpc/`, an `authenticated` SQL session could invoke any function in `private` that has `GRANT EXECUTE TO authenticated`.  
> **Correction applied:**
> 1. All RLS helper functions in `private` are **zero-user-ID-argument** (`auth.uid()` derived internally) so no caller can ever probe another user's admin status or permissions.
> 2. All internal write/trigger functions (`private.write_admin_audit_log`, `private.prevent_admin_audit_log_mutation`, `private.set_admin_users_updated_at`) have **`REVOKE ALL FROM PUBLIC, anon, authenticated`** so NO untrusted client can execute them directly.

### 4.1 Function Matrix

| Function | Security Mode | Owner | `search_path` | `PUBLIC`/`anon` | `authenticated` | Direct Client Call Risk |
| --- | --- | --- | --- | --- | --- | --- |
| `private.current_user_is_active_admin()` | `SECURITY DEFINER`, `STABLE` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | `GRANT EXECUTE` (RLS) | **Safe:** takes 0 args; checks only `auth.uid()` |
| `private.current_user_has_admin_permission(p_permission text)` | `SECURITY DEFINER`, `STABLE` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | `GRANT EXECUTE` (RLS) | **Safe:** checks only `auth.uid()` + returns boolean |
| `private.write_admin_audit_log(...)` | `SECURITY DEFINER`, `VOLATILE` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | **`REVOKE ALL`** | **Blocked:** uncallable by any client role |
| `private.prevent_admin_audit_log_mutation()` | `TRIGGER`, `SECURITY INVOKER` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | **`REVOKE ALL`** | **Blocked:** trigger-only |
| `private.set_admin_users_updated_at()` | `TRIGGER`, `SECURITY INVOKER` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | **`REVOKE ALL`** | **Blocked:** trigger-only |
| `public.get_my_admin_context()` | `SECURITY DEFINER`, `STABLE` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | `GRANT EXECUTE` | **Safe:** takes 0 args; returns only `auth.uid()` context or 0 rows |
| `public.admin_manage_admin_user(...)` | `SECURITY DEFINER`, `VOLATILE` | `postgres` | `SET search_path = ''` | `REVOKE ALL` | `GRANT EXECUTE` | **Hardened:** enforces `admins.manage`, non-self, advisory lock, last super admin check, atomic audit |

### 4.2 Detailed Specification Per Function

1. **`private.current_user_is_active_admin() RETURNS boolean`**
   - Fully qualified references: `auth.uid()`, `public.admin_users`.
   - Returns `false` immediately if `auth.uid() IS NULL`.
   - Returns `EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND is_active = true)`.
2. **`private.current_user_has_admin_permission(p_permission text) RETURNS boolean`**
   - Fully qualified references: `auth.uid()`, `public.admin_users`, `public.admin_role_permissions`.
   - Input validation: returns `false` if `auth.uid() IS NULL` or `p_permission IS NULL` or `p_permission = 'messages.read'`.
   - Joins `public.admin_users` (`is_active = true`) with `public.admin_role_permissions` on `role`.
3. **`private.write_admin_audit_log(p_action text, p_entity_type text, p_entity_id uuid, p_reason text, p_metadata jsonb DEFAULT '{}'::jsonb) RETURNS uuid`**
   - Owner: `postgres`. `REVOKE ALL FROM PUBLIC, anon, authenticated`.
   - Resolves `v_actor_id := auth.uid()`; raises `42501` (`UNAUTHENTICATED_ACTOR`) if `NULL`.
   - Resolves `v_actor_role` from `public.admin_users WHERE user_id = v_actor_id AND is_active = true`; raises `42501` (`NOT_ACTIVE_ADMIN`) if not found.
   - Validates `p_metadata` is a JSON object and rejects forbidden secret keys (`password`, `token`, `secret`, `access_token`, `refresh_token`, `authorization`, `cookie`).
   - Inserts into `public.admin_audit_logs` within the active transaction and returns the new `id`.
4. **`public.get_my_admin_context() RETURNS TABLE (user_id uuid, role text, is_active boolean, permissions text[])`**
   - Takes **no parameters** (impossible to spoof another user ID).
   - If `auth.uid() IS NULL` or caller is not an active row in `public.admin_users`, returns `0` rows (no error leakage).
   - Otherwise returns the caller's single row with `ARRAY_AGG(permission ORDER BY permission)` from `public.admin_role_permissions`.
5. **`public.admin_manage_admin_user(p_target_user_id uuid, p_role text, p_is_active boolean, p_reason text) RETURNS TABLE (user_id uuid, role text, is_active boolean, updated_at timestamptz)`**
   - `SET LOCAL lock_timeout = '5s';`
   - Derives `v_actor_id := auth.uid()`. Raises `42501` if `NULL` or `NOT private.current_user_has_admin_permission('admins.manage')`.
   - Input validation: rejects `p_target_user_id IS NULL`, invalid `p_role` not in `('super_admin', 'moderator', 'support', 'analyst')`, `p_is_active IS NULL`, or `p_reason` trimmed length outside `3..500`.
   - Self-modification guard: if `v_actor_id = p_target_user_id`, raises `42501` (`SELF_ADMIN_MODIFICATION_FORBIDDEN`).
   - Target existence guard: verifies `EXISTS (SELECT 1 FROM auth.users WHERE id = p_target_user_id)`; raises `P0002` (`TARGET_USER_NOT_FOUND`) if missing.
   - Acquires transaction-scoped exclusive advisory lock: `PERFORM pg_catalog.pg_advisory_xact_lock(7421001, 1);`.
   - Checks existing row for `p_target_user_id` and active `super_admin` count **after** acquiring the lock (see Section 5).
   - Upserts `public.admin_users` (`deactivated_at` set to `now()` when `p_is_active = false`, `NULL` when `true`).
   - Calls `private.write_admin_audit_log(...)` with before/after diff (`previous_role`, `new_role`, `previous_is_active`, `new_is_active`) in the **same transaction**.

---

## 5. Last Super Admin Concurrency Protection Strategy

### 5.1 Why Row-Level `SELECT ... FOR UPDATE` Alone Is Insufficient
Suppose `SA1` and `SA2` are the only two active `super_admin` accounts:
- Transaction `T1` (`SA2` demoting `SA1`) locks only row `SA1`, counts active `super_admin`s = `2`, and sets `SA1.role = 'moderator'`.
- Concurrently, Transaction `T2` (`SA1` demoting `SA2`) locks only row `SA2` (zero lock conflict with `T1`), counts active `super_admin`s = `2` under PostgreSQL `READ COMMITTED`, and sets `SA2.role = 'moderator'`.
- Both commit → **0 active `super_admin`s remain** (write-skew anomaly).

### 5.2 Provably Safe Serialization: Transaction-Scoped Advisory Lock
Every admin-roster mutation (`admin_manage_admin_user` and bootstrap/recovery runbooks) acquires a single deterministic transaction-level lock **before** reading `public.admin_users`:

```sql
SET LOCAL lock_timeout = '5s';
PERFORM pg_catalog.pg_advisory_xact_lock(7421001, 1);
```

**Correctness Proof:**
1. **Mutual Exclusion:** `pg_advisory_xact_lock(7421001, 1)` is an exclusive transaction-scoped lock held until `COMMIT` or `ROLLBACK`. Any concurrent mutation `T2` blocks until `T1` finishes.
2. **Fresh Committed Visibility:** Under PostgreSQL `READ COMMITTED`, once `T1` commits and releases the lock, `T2`'s subsequent `SELECT COUNT(*) FROM public.admin_users WHERE role = 'super_admin' AND is_active = true` takes a fresh statement snapshot that is **guaranteed** to observe `T1`'s committed changes.
3. **Invariant Preservation:** If `v_existing.role = 'super_admin' AND v_existing.is_active = true AND (p_role <> 'super_admin' OR p_is_active = false)` AND `v_active_super_admin_count <= 1`, `T2` immediately raises `P0001` (`LAST_SUPER_ADMIN_PROTECTED`) and rolls back.
4. **Deadlock Freedom & Bounded Wait:** Because there is one deterministic lock key acquired prior to any row lock, cyclic lock waits between admin mutations cannot occur. `SET LOCAL lock_timeout = '5s'` ensures deterministic `55P03` (`lock_not_available`) errors instead of unbounded hangs.

### 5.3 Two-Transaction Concurrency Test Plan (Staging / Local Only — NEVER Production)
Precondition: Isolated staging/local DB with exactly 2 active `super_admin` accounts (`SA1`, `SA2`).

1. **Test C1 — Simultaneous Cross-Demotion (Commit Path):**
   - **Session 1 (`SA2`):** `BEGIN; SELECT * FROM public.admin_manage_admin_user('<SA1>', 'moderator', true, 'Concurrent test 1');` (holds lock `7421001, 1`, does not commit yet).
   - **Session 2 (`SA1`):** `BEGIN; SELECT * FROM public.admin_manage_admin_user('<SA2>', 'moderator', true, 'Concurrent test 2');` (blocks waiting on advisory lock).
   - **Session 1:** `COMMIT;` → succeeds (`SA1` is now `moderator`, active `super_admin`s = `1`).
   - **Session 2:** Immediately unblocks, counts active `super_admin`s = `1`, raises `LAST_SUPER_ADMIN_PROTECTED`, and rolls back.
   - **Assertion:** `SELECT COUNT(*) FROM public.admin_users WHERE role = 'super_admin' AND is_active = true` equals `1`, and `admin_audit_logs` contains ONLY Session 1's committed change.
2. **Test C2 — Simultaneous Cross-Deactivation (Rollback Path):**
   - Repeat with `p_is_active = false`, but **Session 1** executes `ROLLBACK;`.
   - **Session 2** unblocks, sees active `super_admin`s = `2`, succeeds, and commits.
   - **Assertion:** `1` active `super_admin` remains (`SA1`), and `admin_audit_logs` contains ONLY Session 2's committed change (zero misleading audit entry from Session 1's rolled-back transaction).

---

## 6. Reusable Audit Logging Architecture

- **Centralized Write Helper:** All future administrative RPCs call `private.write_admin_audit_log(p_action, p_entity_type, p_entity_id, p_reason, p_metadata)` inside the same SQL transaction as the state mutation.
- **Trusted Actor Resolution:** `actor_id` is ALWAYS `auth.uid()` and `actor_role` is ALWAYS queried from `public.admin_users` (`is_active = true`). Client parameters can NEVER spoof actor identity or role.
- **Transactional Atomicity:** If any validation, authorization check, or business mutation fails, the enclosing transaction rolls back — ensuring **failed actions never leave misleading success audit rows**.
- **Action Taxonomy for Future Tasks:**
  - Role/Admin Management (Task 5): `admin.grant`, `admin.role_change`, `admin.activate`, `admin.deactivate`, `admin.bootstrap`, `admin.break_glass_recovery`
  - User Moderation: `user.suspend`, `user.unsuspend`, `user.ban`
  - Listing Moderation: `listing.reject`, `listing.archive`, `listing.restore`
  - Report Triage: `report.in_review`, `report.resolve`, `report.dismiss`
  - Admin Notices: `notification.admin_notice`
  - Categories & Settings: `category.create`, `category.update`, `category.toggle`, `settings.update`
- **Data Minimization:** `metadata` stores only non-sensitive before/after state fields (e.g., `previous_status`, `new_status`, `previous_role`, `new_role`). Passwords, JWTs, cookies, push tokens, and private chat message bodies are strictly forbidden.
- **Honest Trigger Limitation:** `BEFORE UPDATE OR DELETE OR TRUNCATE` triggers protect `public.admin_audit_logs` against `anon`, `authenticated`, and all application roles, but **cannot stop a PostgreSQL superuser or table owner (`postgres` / `supabase_admin`)** who can disable or drop triggers. Mitigation: restrict Supabase Dashboard/SQL Editor access with MFA and least-privilege team access, avoid `service_role` in app code, and plan periodic immutable external log export/archival before production compliance milestones.

---

## 7. Foreign Key & Audit Retention Analysis

| Foreign Key | Proposed Policy | Impact on Account Deletion & Audit Retention |
| --- | --- | --- |
| `admin_users.user_id → auth.users(id)` | **`ON DELETE RESTRICT`** *(corrected from `CASCADE`)* | Prevents silently cascading deletion of an `admin_users` row via `auth.users` deletion, which could otherwise bypass the last-super-admin protection and erase admin roster history. Operational rule: deactivate admins (`is_active = false`), never hard-delete active admin accounts. |
| `admin_users.created_by → auth.users(id)` | **`ON DELETE SET NULL`** | Preserves the target admin's record if a former creator account were ever purged; original creation actor remains recorded in `admin_audit_logs`. |
| `admin_audit_logs.actor_id → auth.users(id)` | **`ON DELETE RESTRICT`** | Intentionally prevents deleting any `auth.users` row that authored administrative audit records, preserving non-repudiation and compliance history. Operational consequence: former admins must be deactivated (`is_active = false`) and disabled in Supabase Auth rather than hard-deleted. |

---

## 8. First Super Admin Bootstrap & Break-Glass Recovery

### 8.1 One-Time Bootstrap Procedure (Operator SQL Editor Only — Never in Migration)
Real account UUIDs or emails are **never** committed to `supabase/migrations/`. After the migration is applied, the project owner runs this one-time guarded block in the Supabase SQL Editor, replacing `<TARGET_OWNER_UUID>`:

```sql
DO $$
DECLARE
  v_target_id uuid := '<TARGET_OWNER_UUID>'::uuid;
  v_email_confirmed boolean;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(7421001, 1);

  -- Guard 1: Prevent silent creation of additional admins once bootstrapped
  IF EXISTS (
    SELECT 1 FROM public.admin_users WHERE role = 'super_admin' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'BOOTSTRAP_ALREADY_COMPLETED: An active super_admin already exists.';
  END IF;

  -- Guard 2: Target account must already exist in auth.users with confirmed email
  SELECT (email_confirmed_at IS NOT NULL)
  INTO v_email_confirmed
  FROM auth.users
  WHERE id = v_target_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_USER_NOT_FOUND: Account must exist in auth.users first.';
  END IF;

  IF NOT v_email_confirmed THEN
    RAISE EXCEPTION 'TARGET_EMAIL_UNCONFIRMED: Confirm email before granting super_admin.';
  END IF;

  INSERT INTO public.admin_users (user_id, role, is_active, created_by)
  VALUES (v_target_id, 'super_admin', true, NULL);

  INSERT INTO public.admin_audit_logs (
    actor_id, actor_role, action, entity_type, entity_id, reason, metadata
  )
  VALUES (
    v_target_id,
    'super_admin',
    'admin.bootstrap',
    'admin_user',
    v_target_id,
    'Initial one-time super_admin bootstrap',
    jsonb_build_object('role', 'super_admin', 'is_active', true)
  );
END $$;
```

### 8.2 Verification Steps
1. Verify `SELECT user_id, role, is_active, created_at FROM public.admin_users;` returns exactly `1` active `super_admin` row.
2. Verify `SELECT action, entity_id, created_at FROM public.admin_audit_logs WHERE action = 'admin.bootstrap';` returns `1` row.
3. Sign into the Admin Dashboard with that account and confirm server-side `get_my_admin_context()` returns `role = 'super_admin'` with all `18` permissions.

### 8.3 Break-Glass Recovery (If the Only Active Super Admin Becomes Inaccessible)
If the sole active `super_admin` loses access (lost device/MFA or compromised credentials):
1. Project owner authenticates into the Supabase Dashboard (requires Supabase org owner credentials + MFA).
2. Confirm a verified replacement account exists in `auth.users` with `email_confirmed_at IS NOT NULL`.
3. Inside a single transaction acquiring `pg_advisory_xact_lock(7421001, 1)`:
   - Upsert the replacement account as `super_admin` (`is_active = true`).
   - Deactivate the inaccessible account (`is_active = false`, `deactivated_at = now()`).
   - Insert an `admin.break_glass_recovery` row into `public.admin_audit_logs` documenting the incident reference and replacement UUID.
4. Revoke refresh tokens / sessions for the compromised account in Supabase Auth and complete a post-incident review.

---

## 9. Migration & Audit-Preserving Rollback Plan

### 9.1 Migration File & Idempotency
- **File (to be created only after explicit approval):** `supabase/migrations/20261226143000_create_admin_rbac_foundation.sql`
- **Idempotency guarantees:** `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `INSERT ... ON CONFLICT (role, permission) DO NOTHING`, `DROP POLICY IF EXISTS` before `CREATE POLICY`, `CREATE OR REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS` before `CREATE TRIGGER`.
- **Ownership:** All tables, triggers, and functions created as migration owner (`postgres`).
- **RLS & Grants:** RLS explicitly enabled on all 3 tables; `REVOKE ALL` from `PUBLIC`, `anon`, and `authenticated` applied before minimal `SELECT` / `EXECUTE` grants.

### 9.2 Two-Tier Rollback Plan (Protects Historical Audit Logs)

#### Tier 1 — Standard Operational Rollback (Default — **Preserves `admin_audit_logs`**)
Use this if RBAC must be disabled without destroying historical accountability:
1. Revoke `EXECUTE` on `public.admin_manage_admin_user` and `public.get_my_admin_context` from `authenticated`.
2. Drop `public.admin_manage_admin_user`, `public.get_my_admin_context`, `private.current_user_has_admin_permission`, `private.current_user_is_active_admin`, and `private.write_admin_audit_log`.
3. Revoke `SELECT` from `authenticated` on `public.admin_users`, `public.admin_role_permissions`, and `public.admin_audit_logs` (tables remain locked down and historical audit data is **preserved**).
4. Revert `admin-dashboard/` server authorization guards to Task 4 authentication-only mode and regenerate `database.types.ts`.

#### Tier 2 — Full Destructive Teardown (Explicit Written Operator Approval Only)
Only permitted after exporting `public.admin_audit_logs` (or verifying zero production audit records):
1. Drop triggers on `public.admin_audit_logs` and `public.admin_users`.
2. Drop all RBAC functions (`admin_manage_admin_user`, `get_my_admin_context`, `private.*` helpers/triggers).
3. Drop tables in reverse dependency order: `public.admin_audit_logs` → `public.admin_role_permissions` → `public.admin_users`.
4. Mobile application remains 100% unaffected in both tiers.

---

## 10. Server-Side Authorization API (Next.js `admin-dashboard/`, Phase B)

Isolated under `admin-dashboard/src/features/auth/services/authorization.service.ts` (server-only, zero client trust):
- `requireAuthenticatedUser()` — verifies Supabase Auth session via `auth.getUser()` (Task 4).
- `requireAdmin()` — calls `requireAuthenticatedUser()` + server-side `supabase.rpc("get_my_admin_context")` → denies by default (`403` / local sign-out + redirect) if not an active admin.
- `requirePermission(permission)` — calls `requireAdmin()` and enforces exact permission membership (never trusts client props, headers, or `user_metadata`).
- `requireAnyPermission(permissions)` — calls `requireAdmin()` and requires at least one matching permission.
- `withAdminPermission(permission, handler)` — reusable Server Action / Route Handler wrapper that enforces authorization before running any handler logic.

---

## 11. Security Test Plan (To Be Executed in Phase B After Approval)

1. **Role × Permission Matrix Verification:** Test all 4 roles (`super_admin`, `moderator`, `support`, `analyst`) against all 18 permissions + `messages.read` (76 matrix assertions).
2. **Negative Authorization Tests:**
   - Unauthenticated (`anon`) requests to tables, RPCs, and protected routes → denied.
   - Normal authenticated student → `get_my_admin_context()` returns empty; `admin_users`, `admin_role_permissions`, `admin_audit_logs` return 0 rows; `admin_manage_admin_user` rejected with `42501`.
   - Forged client-side role values (`user_metadata.role = 'super_admin'`, forged headers/body) → completely ignored, access denied.
   - Direct API / Route Handler calls and unauthorized Server Actions → `401`/`403` without mutating DB.
   - Self-escalation / self-demotion / self-deactivation attempts → rejected (`SELF_ADMIN_MODIFICATION_FORBIDDEN`).
   - Direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` attempts on `admin_audit_logs` and `admin_users` → rejected.
3. **Concurrency Test (Staging/Local Only):** Execute Tests C1 and C2 from Section 5.3.
4. **Mobile Regression Verification:** Confirm mobile app auth, listings, search, favorites, chat, ratings, and notifications remain unaffected.

---

## 12. Remaining Risks & Mitigations

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Table owner / superuser can bypass DB triggers on `admin_audit_logs` | Medium | Restrict Supabase Dashboard access with MFA, avoid `service_role` in app code, and add external immutable log archival for production compliance. |
| Single `super_admin` lockout | Medium | Documented Break-Glass Recovery runbook (Section 8.3) + recommendation to maintain 2 trusted `super_admin` accounts once operational. |
| `auth_leaked_password_protection` disabled in Supabase Auth (from Task 1 `SEC-05`) | Medium | Enable HaveIBeenPwned leaked-password protection in Supabase Auth settings before production launch. |
| Session revocation lag if an admin is deactivated mid-session | Low | Every server request checks `get_my_admin_context()` / RLS `is_active = true` live in PostgreSQL, so deactivation takes effect **immediately** on the very next request regardless of JWT expiry. |
