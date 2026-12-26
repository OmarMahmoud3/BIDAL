# BIDAL Admin Dashboard — Task 5 Phase A.2 Security Design Review Report

**Date:** 2026-12-26  
**Scope:** Security review and architectural corrections for the proposed Task 5 RBAC implementation plan  
**Mode:** Design & Review ONLY — **Zero SQL executed, zero migrations created/modified, zero code or Git changes**  
**Full Corrected Specification:** [ADMIN_RBAC_IMPLEMENTATION_PLAN.md](file:///c:/Users/om776/Desktop/BIDAL/docs/ADMIN_RBAC_IMPLEMENTATION_PLAN.md)

---

## 1. Summary of Security Corrections Made

| # | Review Area | Weakness Identified in Initial Phase A Plan | Correction Applied in Phase A.2 |
|---:|---|---|---|
| 1 | **Last Super Admin Concurrency** | Row-level `SELECT ... FOR UPDATE` on a single target row allows write-skew when two `super_admin`s concurrently demote/deactivate each other, leaving `0` active `super_admin`s. | Replaced with deterministic transaction-scoped advisory lock `pg_catalog.pg_advisory_xact_lock(7421001, 1)` + `SET LOCAL lock_timeout = '5s'`, acquired **before** counting active `super_admin`s and mutating `admin_users`. Added formal proof and two-session staging concurrency test plan. |
| 2 | **Permission Matrix & RLS Alignment** | Initial summary did not enumerate all 18 permissions in-place or add a database-level block against `messages.read`. | Documented complete 4-role × 18-permission matrix + explicit `DENY` for `messages.read` backed by `CHECK (permission <> 'messages.read')`. Verified `admins.read`, `admins.manage`, and `audit_logs.read` are exclusive to `super_admin`, and aligned every RLS policy 1:1. |
| 3 | **Audit Logging Architecture** | Audit insert was described inline inside `admin_manage_admin_user` without a reusable helper or `TRUNCATE` protection, and owner-bypass limitations were not explicitly documented. | Designed reusable `private.write_admin_audit_log(...)` (`REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`) resolving `actor_id = auth.uid()` and `actor_role` from DB, rejecting secret keys in `metadata`, writing transactionally, adding `BEFORE TRUNCATE` trigger, and explicitly documenting superuser/owner trigger limitations. |
| 4 | **`SECURITY DEFINER` & `private` Schema Exposure** | Existing migration `20261225005600` already granted `USAGE ON SCHEMA private TO authenticated`, meaning a parameterized `private.is_active_admin(p_user_id)` with `GRANT EXECUTE TO authenticated` could allow probing other users' admin status in raw SQL. | Replaced parameterized RLS helpers with **zero-user-ID-argument** functions (`private.current_user_is_active_admin()` and `private.current_user_has_admin_permission(p_permission)`) that always evaluate `auth.uid()` internally, and revoked `EXECUTE` on all internal write/trigger functions from `PUBLIC`, `anon`, and `authenticated`. |
| 5 | **First Super Admin Bootstrap** | Needed explicit anti-re-run guard, email confirmation check, and break-glass lockout recovery. | Added guarded one-time SQL runbook (never hardcoded in migrations) using advisory lock `7421001, 1`, `BOOTSTRAP_ALREADY_COMPLETED` guard, `email_confirmed_at IS NOT NULL` check, atomic `admin.bootstrap` audit log, verification queries, and Break-Glass Recovery runbook. |
| 6 | **Foreign Key & Audit Retention** | `admin_users.user_id ON DELETE CASCADE` could bypass last-super-admin protection if a `super_admin` were deleted from `auth.users`. | Changed `admin_users.user_id` to **`ON DELETE RESTRICT`**; kept `created_by ON DELETE SET NULL` and `admin_audit_logs.actor_id ON DELETE RESTRICT`, and documented operational impact (deactivate admins via `is_active = false`, never hard-delete). |
| 7 | **Migration & Audit-Preserving Rollback** | Initial rollback dropped `admin_audit_logs` directly, risking accidental loss of historical audit records. | Added explicit idempotency rules, deterministic constraint naming, and a **Two-Tier Rollback Plan**: Tier 1 (default) disables RBAC while **preserving `admin_audit_logs`**; Tier 2 (destructive drop) requires explicit written operator approval after archival. |

---

## 2. Verification of Strict Restrictions

- **SQL executed against Supabase:** None (`0`).
- **Migrations created or modified:** None (`0`).
- **Supabase tables, RLS policies, functions, or triggers changed:** None (`0`).
- **Mobile app (`mobile-app/`) or dashboard code (`admin-dashboard/`) modified:** None (`0`).
- **Git commits or pushes executed:** None (`0`).

---

## 3. Readiness for Phase B Approval

All seven Phase A.2 security concerns have been formally resolved and documented in [ADMIN_RBAC_IMPLEMENTATION_PLAN.md](file:///c:/Users/om776/Desktop/BIDAL/docs/ADMIN_RBAC_IMPLEMENTATION_PLAN.md).

**Awaiting explicit approval** to proceed to **Phase B** (creating and applying `supabase/migrations/20261226143000_create_admin_rbac_foundation.sql`, regenerating `database.types.ts`, implementing Next.js server-side authorization guards, and executing the complete RBAC security test suite).
