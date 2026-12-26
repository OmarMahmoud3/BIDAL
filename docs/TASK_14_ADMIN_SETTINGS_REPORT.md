# BIDAL Admin Dashboard — Task 14: Admin Settings, RBAC Management & Audit Logs Report

**Date:** 2026-12-27  
**Status:** Completed & Verified  
**Supabase Project:** `crlskecxfavjcywlqspl` (`eu-west-1`)  
**Scope:** Administrative users list, role assignment & status management, full 4×18 permissions overview, immutable append-only audit log viewer, and audited platform/admin settings.

---

## 1. Database Migration & Governance Controls

Applied additive migration: [`20261226173000_add_admin_settings_and_governance_rpcs.sql`](../supabase/migrations/20261226173000_add_admin_settings_and_governance_rpcs.sql).

### 1.1 `public.admin_settings`
- RLS enabled (`REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`; `GRANT SELECT` to `authenticated` gated by `private.current_user_has_admin_permission('settings.read')`).
- Zero direct client `INSERT`/`UPDATE`/`DELETE` grants — all updates go through `public.admin_update_setting`.
- Seeded with 6 allowlisted operational settings (no fake payment or shipping switches):
  - `maintenance_mode` (`boolean`)
  - `new_registrations_enabled` (`boolean`)
  - `new_listings_enabled` (`boolean`)
  - `max_images_per_listing` (`integer`, bounds `1..10`)
  - `notification_rate_limit_per_15m` (`integer`, bounds `1..50`)
  - `support_contact_email` (`string`, email format check)

### 1.2 Immutable Audit Logs (`public.admin_audit_logs`)
- Added additive `outcome` column (`success | failure | denied`, default `success`).
- Preserved append-only immutability: `UPDATE` and `DELETE` remain strictly blocked by database triggers and zero write privileges.
- Sensitive actions recorded across the platform:
  - User suspension/restoration (`user.suspend`, `user.unsuspend`)
  - Listing moderation (`listing.reject`, `listing.archive`)
  - Report resolution/dismissal (`report.resolve`, `report.dismiss`)
  - Role grants, changes, and deactivation (`admin.grant`, `admin.role_change`, `admin.deactivate`, `admin.activate`)
  - Admin notification sends (`notification.admin_notice`)
  - Platform setting updates (`setting.update` with `old_value` and `new_value`, zero secrets)

### 1.3 Hardened Governance RPCs (`SECURITY DEFINER`, `SET search_path = ''`)
- `public.admin_list_admin_users()` — requires `admins.read` (`super_admin` only).
- `public.admin_list_audit_logs(p_action, p_entity_type, p_actor_role, p_page, p_page_size)` — requires `audit_logs.read` (`super_admin` only), clamps pagination `1..50`.
- `public.admin_list_settings()` — requires `settings.read` (`super_admin` only).
- `public.admin_update_setting(p_key, p_value_json, p_reason)` — requires `settings.manage` (`super_admin` only), enforces type/range validation and writes atomic `setting.update` audit log.
- Existing `public.admin_manage_admin_user(...)` (from Task 5) enforces `admins.manage`, blocks self-modification, and acquires a transaction-level PostgreSQL advisory lock preventing removal or demotion of the last active Super Admin.

---

## 2. Admin Dashboard Implementation

Implemented under `admin-dashboard/src/features/settings/`:

- **Types & Validation:** `types/settings.types.ts`, `schemas/settings.schema.ts` (allowlisted setting keys, mandatory reason, pagination clamping)
- **Repository & Service:** `repositories/settings.repository.ts`, `services/settings.service.ts` (server-side `requirePermission` per resource)
- **Server Actions:** `actions/settings.actions.ts` (`updateAdminSettingAction`) + existing `manageAdminUserAction` (`withAdminPermission("admins.manage")`)
- **UI Components (RTL Arabic, zero direct Supabase imports, zero inline styles):**
  - `components/admin-users-manager.tsx` (`"use client"`): admin list, active Super Admin counter, self-modification UI guard + server enforcement, role/status editor with mandatory reason and `ConfirmDialog`.
  - `components/permissions-matrix-card.tsx` (Server Component): full 4-role × 18-permission overview explicitly documenting that `messages.read` is denied to all roles.
  - `components/platform-settings-panel.tsx` (`"use client"`): typed controls per setting with mandatory reason and `ConfirmDialog`.
  - `components/audit-logs-viewer.tsx` (`"use client"`): read-only paginated & filterable viewer with zero edit/delete controls.
- **Route & Navigation:**
  - `src/app/(dashboard)/settings/page.tsx` (protected by `requireAnyPermission(["admins.read", "settings.read", "audit_logs.read"], { redirectOnFailure: true })`)
  - Enabled `settings` (`ready: true`) in `src/config/navigation.ts`.

---

## 3. Verification & Test Results

| Verification Suite | Result | Details |
| --- | --- | --- |
| **Controlled PostgreSQL DB Tests** (`BEGIN; ... ROLLBACK;`) | **PASS (7/7)** | Verified: `anon` zero grants; `moderator` denied (`42501`) on all 4 governance RPCs and blocked from creating `super_admin`; `super_admin` role grant + setting update + atomic `setting.update` audit log with `outcome = 'success'`; self-demotion blocked; invalid setting bounds rejected (`22023`); audit log `UPDATE` & `DELETE` blocked; last active `super_admin` deactivation blocked. |
| **Supabase Security Advisor** | **PASS (0 lints)** | Zero security warnings or errors. |
| **Settings Unit Suite** (`scripts/test-settings-module.mjs`) | **PASS (4/4)** | Allowlisted schema validation, pagination clamping, RPC parsing, UI isolation & read-only audit viewer. |
| **RBAC Suite** (`scripts/test-admin-rbac.mjs`) | **PASS (4/4)** | 72 permission-matrix assertions, forged metadata denial, self-modification block. |
| **UI Foundation Suite** (`scripts/test-ui-foundation.mjs`) | **PASS (5/5)** | Zero inline styles, zero Supabase imports in UI, RTL/LTR & ARIA verified. |
| **Prettier / TypeScript / ESLint / Build** | **PASS** | `format:check`, `tsc --noEmit`, `eslint`, and `next build` all passed with 0 errors (`/settings` active). |

---

## 4. Rollback Plan

```sql
DROP FUNCTION IF EXISTS public.admin_update_setting(text, jsonb, text);
DROP FUNCTION IF EXISTS public.admin_list_settings();
DROP FUNCTION IF EXISTS public.admin_list_audit_logs(text, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.admin_list_admin_users();
DROP TABLE IF EXISTS public.admin_settings;
ALTER TABLE public.admin_audit_logs DROP CONSTRAINT IF EXISTS chk_admin_audit_logs_outcome;
ALTER TABLE public.admin_audit_logs DROP COLUMN IF EXISTS outcome;
```
No existing mobile tables, RLS policies, or RBAC foundation tables are harmed by rolling back.
