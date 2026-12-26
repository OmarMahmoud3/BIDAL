# BIDAL — Admin System Architecture & Security Design (`Task 2`)

**Date:** 2026-12-26  
**Status:** Design Proposal — **NOT IMPLEMENTED** (zero database, RLS, Edge Function, or code changes executed; awaiting explicit approval)  
**Inputs:** `docs/ADMIN_BACKEND_AUDIT.md`, `docs/ADMIN_DASHBOARD_ENVIRONMENT_REPORT.md`, live verified schema (`crlskecxfavjcywlqspl`).

---

## 1. High-Level System Architecture

`mobile-app/` and `admin-dashboard/` remain strictly decoupled codebases communicating exclusively through Supabase APIs and PostgreSQL security boundaries.

```mermaid
flowchart TD
  subgraph Mobile["mobile-app (Expo / React Native)"]
    MUI["Student Mobile UI"]
  end

  subgraph Admin["admin-dashboard (Next.js App Router)"]
    direction TB
    Proxy["src/proxy.ts (SSR Cookie Refresh + Auth Gate)"]
    Pres["Presentation Layer (Server & Client UI Components)"]
    App["Application Layer (Server Actions / Route Handlers / Use Cases)"]
    Dom["Domain Layer (RBAC Permissions, Zod Schemas, Domain Types)"]
    Infra["Infrastructure Layer (Typed Repositories + Supabase SSR Server Client)"]
    Proxy --> Pres
    Pres --> App
    App --> Dom
    App --> Infra
  end

  subgraph Supabase["Supabase Backend (crlskecxfavjcywlqspl / eu-west-1)"]
    Auth["Supabase Auth (JWT + HTTP-only SSR Cookies)"]
    RLS["PostgreSQL 17 + RLS + private.has_admin_permission()"]
    RPC["Audited Admin RPCs (SECURITY DEFINER + Atomic Audit Insert)"]
    Tables["public.* Tables + admin_users + admin_audit_logs"]
    Edge["Edge Functions (send-push-notification)"]
    Storage["Storage (avatars, listing-images)"]
    Auth --> RLS
    RLS --> Tables
    RPC --> Tables
  end

  MUI --> Auth
  MUI --> RLS
  Infra --> Auth
  Infra --> RLS
  Infra --> RPC
  Infra --> Edge
  Infra --> Storage
```

### Architectural Separation of Concerns
- **Presentation (`src/app/**`, `src/components/**`, `src/features/*/components/`):** Renders Server/Client UI only. Zero direct Supabase queries, zero raw SQL, zero authorization decisions (UI hides disabled controls for UX only; server always enforces).
- **Application (`src/features/*/services/`, Server Actions, Route Handlers):** Calls `requireAdminPermission(permission)`, validates inputs via Zod, orchestrates repository/RPC calls, returns typed `ActionResult<T>`.
- **Domain (`src/features/*/types/`, `src/features/*/schemas/`, `src/features/auth/domain/permissions.ts`):** Pure TypeScript types, permission constants, role-to-permission mappings, and Zod validation schemas.
- **Infrastructure (`src/lib/supabase/`, `src/features/*/repositories/`):** Typed data access via `@supabase/ssr` server client. Never imports UI components.

---

## 2. Admin Identity & Role-Based Access Control (RBAC)

### 2.1 Identity Model (Zero Client Trust)
- Administrators authenticate via **Supabase Auth** (Email + Password, with MFA/TOTP strongly recommended for `super_admin` in production).
- Admin authority is **NEVER** read from `user_metadata`, client cookies, query parameters, or request bodies.
- The single source of truth is a server-protected PostgreSQL table `public.admin_users` joined to `auth.users(id)`, with:
  - `user_id` (`uuid` PK, FK → `auth.users(id)` ON DELETE CASCADE)
  - `role` (`text` CHECK IN `('super_admin', 'moderator', 'support', 'analyst')`)
  - `is_active` (`boolean NOT NULL DEFAULT true`)
  - `created_by` (`uuid` FK → `auth.users(id)` ON DELETE SET NULL)
  - `created_at`, `updated_at`, `deactivated_at`
- **Hard invariants enforced in PostgreSQL:**
  - Zero client (`anon` or regular `authenticated`) `INSERT`/`UPDATE`/`DELETE` grants on `public.admin_users`.
  - An admin **cannot modify their own role or active status** (`actor_id <> target_user_id` enforced inside `admin_manage_admin_user` RPC + trigger).
  - The system **cannot deactivate or demote the last active `super_admin`** (prevents lockout).
  - First `super_admin` bootstrap is performed once via controlled SQL migration/dashboard operator action — never via a public signup route.

### 2.2 Role Evaluation & Granular Permission Matrix

All 4 proposed roles are justified for BIDAL's Egyptian student marketplace operations:
- **`super_admin`**: Platform owner; full governance including admin management, settings, category management, and audit logs.
- **`moderator`**: Trust & safety operator; reviews reports, moderates listings, suspends/unsuspends abusive accounts, sends moderation notices.
- **`support`**: Student support specialist; read-only investigation of users, listings, reports, transactions, and ratings + ability to send bounded `admin_notice` support messages (cannot suspend users, reject listings, or change roles).
- **`analyst`**: Read-only product/growth analyst; accesses aggregate overview KPIs and analytics dashboards only (no PII drill-down, no moderation writes, no audit logs).

| Granular Permission | `super_admin` | `moderator` | `support` | `analyst` | Description |
|---|:---:|:---:|:---:|:---:|---|
| `overview.read` | Allow | Allow | Allow | Allow | View aggregate dashboard overview KPIs |
| `analytics.read` | Allow | Deny | Deny | Allow | View time-series, category, and governorate analytics |
| `users.read` | Allow | Allow | Allow | Deny | View paginated user list & public/moderation profile metadata (no raw secrets) |
| `users.suspend` | Allow | Allow | Deny | Deny | Suspend or unsuspend a student account with mandatory reason |
| `listings.read` | Allow | Allow | Allow | Deny | View all listings (including paused, sold, rejected, archived) |
| `listings.moderate` | Allow | Allow | Deny | Deny | Reject, archive, or restore moderated listings with mandatory reason |
| `categories.read` | Allow | Allow | Allow | Allow | View active and inactive categories |
| `categories.manage` | Allow | Deny | Deny | Deny | Create, edit, reorder, or toggle `is_active` on categories |
| `reports.read` | Allow | Allow | Allow | Deny | View user/listing/conversation report queue (metadata only) |
| `reports.resolve` | Allow | Allow | Deny | Deny | Transition report status (`in_review`, `resolved`, `dismissed`) with resolution note |
| `transactions.read` | Allow | Allow | Allow | Deny | View transaction status & timeline metadata (read-only) |
| `ratings.read` | Allow | Allow | Allow | Deny | View verified seller ratings & comments |
| `notifications.send` | Allow | Allow | Allow | Deny | Send server-validated `admin_notice` notifications (rate-limited & audited) |
| `admins.read` | Allow | Deny | Deny | Deny | View admin staff directory & roles |
| `admins.manage` | Allow | Deny | Deny | Deny | Assign/change/deactivate admin roles (self-modification strictly forbidden) |
| `audit_logs.read` | Allow | Deny | Deny | Deny | Read immutable administrative audit log |
| `settings.read` | Allow | Deny | Deny | Deny | View platform operational settings |
| `settings.manage` | Allow | Deny | Deny | Deny | Update platform operational settings |
| **`messages.read` (Private Chat)** | **Deny** | **Deny** | **Deny** | **Deny** | **Private student messages are NEVER exposed in the dashboard by default** |

---

## 3. Authentication & Authorization Flows

### 3.1 Admin Authentication Flow

```mermaid
sequenceDiagram
  participant Browser as Admin Browser
  participant Action as Next.js Server Action (/login)
  participant Auth as Supabase Auth
  participant DB as PostgreSQL (admin_users + audit_logs)

  Browser->>Action: Submit email + password (Zod validated)
  Action->>Auth: signInWithPassword({ email, password })
  alt Invalid credentials
    Auth-->>Action: AuthError
    Action-->>Browser: Generic Arabic error (no account enumeration)
  else Valid Auth session
    Auth-->>Action: HTTP-only SSR session cookies
    Action->>DB: RPC private.get_my_admin_context() using verified auth.uid()
    alt Not in admin_users OR is_active = false
      Action->>Auth: signOut({ scope: "local" })
      Action-->>Browser: Access denied ("هذا الحساب غير مصرح له بدخول لوحة الإدارة")
    else Active admin found
      Action->>DB: Log admin.login event in admin_audit_logs
      Action-->>Browser: Redirect to / (Dashboard Overview)
    end
  end
```

### 3.2 Multi-Layer Server-Side Authorization Flow

Every protected request passes **four independent defense-in-depth gates**:

1. **Gate 1 — `src/proxy.ts` (Edge/Node Request Boundary):**
   - Refreshes Supabase SSR cookies via `updateSupabaseSession()`.
   - Calls `supabase.auth.getUser()` (server-verified JWT, never `getSession()` alone).
   - Redirects unauthenticated requests on `(dashboard)` routes to `/login`.
2. **Gate 2 — `src/app/(dashboard)/layout.tsx` (Server Component Layout):**
   - Calls `requireActiveAdmin()` which queries `admin_users` via the server Supabase client.
   - If not an active admin, signs out locally and redirects to `/login?error=unauthorized`.
   - Passes only `{ userId, fullName, role, permissions }` to the shell UI.
3. **Gate 3 — Every Page, Server Action, and Route Handler:**
   - Calls `await requireAdminPermission("reports.resolve")` (never relies on layout or proxy alone!).
   - Validates all inputs on the server with Zod schemas before touching any repository.
4. **Gate 4 — PostgreSQL RLS & Audited `SECURITY DEFINER` RPCs:**
   - Even if a Next.js guard were ever bypassed, PostgreSQL enforces `private.has_admin_permission(auth.uid(), 'reports.resolve')` inside RLS policies and RPC bodies before reading or mutating any row.
   - **No `service_role` key is required for routine admin reads or writes** because the authenticated admin's JWT is verified directly by PostgreSQL RLS and audited RPCs!

---

## 4. Protected Route, Server Action, & Repository Architecture

### 4.1 Route Map
- Public auth route: `/login` (redirects to `/` if already an active admin).
- Public health route: `/api/health` (non-sensitive liveness only).
- Protected dashboard routes under `src/app/(dashboard)/`:
  - `/` (`overview.read`)
  - `/users` (`users.read`)
  - `/listings` (`listings.read`)
  - `/reports` (`reports.read`)
  - `/transactions` (`transactions.read`)
  - `/notifications` (`notifications.send`)
  - `/analytics` (`analytics.read`)
  - `/settings` (`settings.read` / `admins.read` / `audit_logs.read`)
- Unauthorized route access renders a clean `403 Forbidden` Arabic state (never leaks data).

### 4.2 Repository & Service Contract
- Every feature exposes a clean server-side boundary:
  - `repositories/*.repository.ts`: Receives `SupabaseClient` from `createSupabaseServerClient()`, executes typed queries/RPCs, returns normalized domain objects. Zero `any`.
  - `services/*.service.ts`: Calls `requireAdminPermission(...)`, runs Zod validation, calls repository, maps errors into safe Arabic `ActionResult<T>`.
  - `schemas/*.schema.ts`: Shared Zod schemas for form validation (React Hook Form) and server-side action validation.
  - `index.ts`: Explicit public exports only.

---

## 5. Audit Logging Design (`public.admin_audit_logs`)

Every sensitive administrative action writes an **immutable, append-only** audit record inside the same PostgreSQL transaction as the mutation:

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | `gen_random_uuid()` |
| `actor_id` | `uuid` NOT NULL | FK → `auth.users(id)` (derived strictly from `auth.uid()`) |
| `actor_role` | `text` NOT NULL | Role snapshot at time of action |
| `action` | `text` NOT NULL | e.g., `user.suspend`, `listing.reject`, `report.resolve`, `category.update`, `admin.role_change`, `notification.admin_notice` |
| `entity_type` | `text` NOT NULL | e.g., `profile`, `listing`, `report`, `category`, `admin_user`, `notification` |
| `entity_id` | `uuid` NULL | Target entity UUID |
| `reason` | `text` NULL | Mandatory for destructive/moderation actions (`min 5`, `max 500` chars) |
| `metadata` | `jsonb` NOT NULL DEFAULT `'{}'` | Safe before/after state diff (strictly NO passwords, tokens, or message bodies) |
| `created_at` | `timestamptz` NOT NULL DEFAULT `now()` | Indexed `(created_at DESC)` and `(entity_type, entity_id)` |

- **Immutability:** No `UPDATE` or `DELETE` grants for any role (`authenticated`, `anon`); `BEFORE UPDATE OR DELETE` trigger raises an exception even against accidental direct writes.
- **Read Access:** Restricted strictly to `admins` holding `audit_logs.read` (`super_admin` only).

---

## 6. Error Handling, Validation, Pagination, Filtering, & Search

- **Validation:** Every Server Action and Route Handler validates inputs with Zod (`UUID` checks, enum allowlists, string length bounds, clamped pagination).
- **Error Handling:** Typed discriminated union `{ ok: true; data: T } | { ok: false; code: AdminErrorCode; message: string }`. Never expose raw PostgreSQL stack traces or constraint internals to the browser; log structured non-sensitive error metadata on the server. No silent empty `catch` blocks.
- **Pagination, Filtering & Search:**
  - Server-side pagination via Supabase `.range(from, to)` with clamped `page >= 1` and `pageSize` between `1` and `50` (default `20`).
  - Sort columns strictly validated against per-table TypeScript `const` allowlists (never raw user strings).
  - Arabic/English search sanitized identically to mobile `F-01` (strip control chars & PostgREST syntax delimiters) or executed via parameterized PostgreSQL `ILIKE` inside RPCs.

---

## 7. Data Privacy & Retention Considerations

- **Private Messages Excluded:** `public.conversations` and `public.messages` are NOT readable by admins. For conversation reports (`target_conversation_id`), moderators see only report `reason`, `details`, reporter/reported IDs, and linked listing metadata.
- **Student PII Minimization:**
  - `profiles.school_name` is excluded from default user tables and shown only if explicitly justified in a future approved safety flow.
  - `push_tokens.expo_push_token` is never displayed in dashboard UI.
  - `auth.users` password hashes, recovery tokens, and OAuth tokens are never queried or returned.
- **Retention:**
  - `admin_audit_logs`: Retain minimum 12–24 months (append-only, archive via scheduled job if needed).
  - Resolved `reports`: Retain metadata for repeat-offender detection; purge free-text details according to future privacy policy.

---

## 8. Proposed Database Changes & Draft Migrations (DESIGN ONLY — NOT APPLIED)

> **Important:** None of the SQL below has been created as a migration file or executed against Supabase. It is proposed for review and approval before Task 3.

### Proposed Migration 1 — `admin_rbac_and_audit_logs.sql`
- Create `public.admin_users` (`user_id`, `role`, `is_active`, `created_by`, `created_at`, `updated_at`, `deactivated_at`) with RLS enabled and `REVOKE ALL` from `PUBLIC` and `anon`.
- Create `public.admin_role_permissions` (`role`, `permission`, PK `(role, permission)`) seeded with the exact matrix in Section 2.2 (makes permissions auditable and extensible without hardcoded SQL sprawl).
- Create `private.has_admin_permission(p_user_id uuid, p_permission text) RETURNS boolean` (`SECURITY DEFINER`, `SET search_path = ''`, checks `admin_users.is_active = true` joined with `admin_role_permissions`).
- Create `public.get_my_admin_context()` RPC (returns `{ role, is_active, permissions }` strictly for `auth.uid()`, returns empty if not an active admin).
- Create `public.admin_audit_logs` with immutability trigger (`BEFORE UPDATE OR DELETE`) and `SELECT` policy restricted to `private.has_admin_permission((select auth.uid()), 'audit_logs.read')`.
- Create `public.admin_manage_admin_user(...)` RPC (`super_admin` only via `admins.manage`, blocks self-modification, blocks removing last active `super_admin`, writes atomic audit log).

### Proposed Migration 2 — `admin_moderation_extensions.sql`
- Extend `public.profiles`: add `account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'banned'))`, `suspended_at timestamptz`, `suspension_reason text`, plus trigger preventing users from modifying their own `account_status`.
- Extend `public.reports`: add `reviewed_by uuid REFERENCES auth.users(id)`, `reviewed_at timestamptz`, `resolution_note text`, expand `status` check to `('open', 'in_review', 'resolved', 'dismissed')`.
- Add admin `SELECT` RLS policies (gated by `private.has_admin_permission((select auth.uid()), ...)`) on `listings`, `listing_images`, `categories`, `reports`, `transactions`, `user_blocks`.
- Add audited `SECURITY DEFINER` RPCs for mutations: `admin_moderate_listing`, `admin_resolve_report`, `admin_set_user_account_status`, `admin_upsert_category`, `admin_send_notice`.

### Proposed Migration 3 — `security_hygiene_remediation.sql` (Optional / Separate Approval)
- Fix `SEC-02`: correct `seller_ratings_insert_buyer` policy self-comparison (`t.seller_id = seller_ratings.seller_id AND t.listing_id = seller_ratings.listing_id`).
- Fix `SEC-07`: revoke residual non-DML grants (`REFERENCES`, `TRIGGER`, `TRUNCATE`) from `anon` on legacy tables.
- Address `PERF-01`: wrap bare `auth.uid()` calls in `(select auth.uid())` across the 14 flagged policies.

---

## 9. Threat Model & Security Risks

| Threat | Attack Vector | Mitigation in Design |
|---|---|---|
| **Student Logs Into Admin Dashboard** | Normal student signs in at `/login` with valid BIDAL credentials. | Server action checks `get_my_admin_context()`; non-admin is immediately signed out locally (`scope: 'local'`) and denied access; all RLS/RPCs independently reject non-admins. |
| **Client-Side Role Spoofing** | Attacker modifies browser state, cookies, or calls `supabase.auth.updateUser({ data: { role: 'super_admin' } })`. | `user_metadata` is completely ignored; authority is verified solely against `public.admin_users` inside PostgreSQL. |
| **Privilege Escalation / Self-Promotion** | A `moderator` attempts to `INSERT`/`UPDATE` `admin_users` or promote themselves to `super_admin`. | Zero direct write grants on `admin_users`; `admin_manage_admin_user` requires `admins.manage` AND rejects `actor_id = target_user_id`. |
| **Last Super-Admin Lockout** | Accidental or malicious deactivation of the only `super_admin`. | Trigger/RPC enforces `COUNT(*) >= 1` active `super_admin` remaining. |
| **Admin Audit Tampering** | Compromised admin attempts to delete or edit `admin_audit_logs` to hide actions. | Append-only table; no `UPDATE`/`DELETE` grants + PostgreSQL trigger blocks mutations; audit rows written atomically inside RPCs. |
| **Private Chat Surveillance** | Rogue or curious staff member attempts to read private student messages. | `messages` and `conversations` have NO admin `SELECT` policy; dashboard has no message-reading repository or route. |
| **IDOR / Parameter Tampering** | Admin manipulates `entityId`, `sortBy`, or pagination in API/Action payloads. | Strict Zod UUID validation, sort-column allowlists, clamped pagination (`1..50`), and server-derived `actor_id = auth.uid()`. |
| **Leaked `service_role` Key** | Developer accidentally imports a privileged key into Next.js client bundle. | Design uses authenticated admin JWT + RLS/RPCs (no `service_role` in Next.js); `env.ts` explicitly rejects `sb_secret_*` keys. |

---

## 10. Testing Strategy (For Subsequent Implementation Tasks)

1. **PostgreSQL Negative Authorization Tests (Live Isolated Test Accounts):**
   - `anon`: denied on `admin_users`, `admin_audit_logs`, `reports`, `listings`, and all admin RPCs (`HTTP 401/403` / `42501`).
   - Regular student (`authenticated`, not in `admin_users`): denied on `get_my_admin_context()` (empty), denied on all admin RPCs, denied on `admin_audit_logs`, cannot modify `profiles.account_status` or `admin_users`.
   - `analyst`: allowed `overview.read` & `analytics.read`; denied `users.read`, `users.suspend`, `listings.moderate`, `reports.resolve`, `admins.manage`, `audit_logs.read`.
   - `support`: allowed read views & `notifications.send`; denied `users.suspend`, `listings.moderate`, `reports.resolve`, `admins.manage`.
   - `moderator`: allowed moderation RPCs (`users.suspend`, `listings.moderate`, `reports.resolve`); denied `categories.manage`, `admins.manage`, `audit_logs.read`, and denied `messages` reads.
   - `super_admin`: allowed `admins.manage` on other users, **denied** self-demotion/self-deactivation, **denied** removing last `super_admin`, **denied** `UPDATE`/`DELETE` on `admin_audit_logs`, **denied** reading private `messages`.
2. **Next.js Server Guard & Route Tests:**
   - Unauthenticated access to `/` or any `/api/admin/*` redirects to `/login` or returns `401`.
   - Authenticated non-admin student receives `403` / immediate local sign-out.
   - Wrong-role admin calling a Server Action or Route Handler receives `403` without mutating DB or leaking data.
3. **Mobile Regression Tests:**
   - Confirm existing student mobile flows (login, listings, search, favorites, chat, ratings, notifications) remain 100% unaffected after any future migration.
