# BIDAL Admin Dashboard — Task 17: Production Deployment Report

**Date:** 2026-12-27  
**Status:** Deployed to Vercel Production & Live-Verified  
**Hosting Platform:** Vercel (`omar-ad38/bidal-admin-dashboard`)  
**Production URL:** `https://bidal-admin-dashboard.vercel.app`  
**Deployment ID:** `dpl_7mXUBBBhEqBvDPsTqDRjFvdxcdw4` (`READY`, `target: production`)  
**Inspector URL:** `https://vercel.com/omar-ad38/bidal-admin-dashboard/7mXUBBBhEqBvDPsTqDRjFvdxcdw4`  
**Security Prerequisite Gate:** **PASS** — 0 Critical and 0 High findings (`docs/ADMIN_COMPREHENSIVE_QA_REPORT.md` + `docs/ADMIN_SECURITY_HARDENING_REPORT.md`).

---

## 1. Deployment Configuration

- **GitHub Repository:** `https://github.com/OmarMahmoud3/BIDAL` (connected to Vercel project `omar-ad38/bidal-admin-dashboard`)
- **Application Root Directory:** `admin-dashboard/`
- **Framework Preset:** Next.js `16.5.3` (App Router + Turbopack)
- **Build Command:** `next build` (completed cleanly in 35s on Vercel)
- **Node.js / Output:** Next.js default serverless + edge proxy output
- **HTTPS:** Enforced automatically by Vercel with `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- **Deployment Protection:** Vercel Authentication (`vercel_authentication`) is currently active on the project; disable or scope to Preview only in Vercel Project Settings if external admins without Vercel accounts need direct access.

### Custom Subdomain Configuration (`admin.bidal.app`)
- Checked Vercel team domains (`vercel domains ls --scope omar-ad38`): `bidal.app` is not currently attached to the Vercel account.
- Once `bidal.app` is acquired/configured at your DNS registrar:
  1. Add `admin.bidal.app` in Vercel Project Settings → Domains (or `vercel domains add admin.bidal.app --scope omar-ad38`).
  2. Add DNS record at registrar: `CNAME admin -> cname.vercel-dns.com`.
  3. Add `https://admin.bidal.app/**` to Supabase Dashboard → Authentication → URL Configuration → Redirect URLs (while preserving existing mobile deep links `bidal://auth/callback` and `bidal://auth/reset-password`).

---

## 2. Environment Configuration (Zero Secret Values Exposed)

Environment variables were configured separately across **Production**, **Preview**, and **Development** in Vercel (`vercel env ls --scope omar-ad38`):

| Variable Name | Vercel Type | Environments | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Config | Production, Preview, Development | Points to shared BIDAL Supabase project (`crlskecxfavjcywlqspl`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Config | Production, Preview, Development | Public publishable anon key only; RLS enforced on all queries. |

- **Zero server secrets (`service_role`, `sb_secret_`, DB passwords) exist in `NEXT_PUBLIC_*` or in Vercel.**
- `.env` and `.env.local` remain strictly gitignored and uncommitted.

---

## 3. Supabase Authentication & Callback Configuration

- Admin authentication uses email + password via Server Actions (`supabase.auth.signInWithPassword`) and HTTP-only SSR cookies (`@supabase/ssr`), so no OAuth redirect callback is required for standard admin login.
- Existing mobile app deep links (`bidal://auth/callback`, `bidal://auth/reset-password`) and `Site URL` remain untouched.
- If password reset or magic-link flows are ever enabled for the web dashboard in the future, add `https://bidal-admin-dashboard.vercel.app/**` (and `https://admin.bidal.app/**`) to Supabase Redirect URLs.

---

## 4. Live Post-Deployment Verification Results

Executed directly against `https://bidal-admin-dashboard.vercel.app` via `vercel curl`:

| Check | Endpoint | Observed Result | Status |
| --- | --- | --- | --- |
| **Health & Supabase Wiring** | `GET /api/health` | `HTTP/1.1 200 OK`, `{"status":"ok","app":"bidal-admin-dashboard","supabaseConfigured":true}`, `Cache-Control: no-store, max-age=0` | **PASS** |
| **HTTP Security Headers** | `/api/health`, `/login` | Verified live: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, `Content-Security-Policy` (locked to `crlskecxfavjcywlqspl.supabase.co`), and absence of `X-Powered-By`. | **PASS** |
| **Login Page Availability** | `GET /login` | `HTTP/1.1 200 OK`, `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` | **PASS** |
| **Protected Route Guards (8/8)** | `/`, `/users`, `/listings`, `/reports`, `/transactions`, `/notifications`, `/analytics`, `/settings` | Every route returned `HTTP/1.1 307 Temporary Redirect` → `/login?reason=auth_required...` | **PASS** |
| **Route Enumeration Protection** | `/does-not-exist-t17` | `HTTP/1.1 307 Temporary Redirect` to `/login` when unauthenticated | **PASS** |
| **Pre-Deploy Automated Suites** | 13 local test suites + DB tests | All 13 suites PASS, `format:check` PASS, `tsc --noEmit` PASS, `eslint` PASS, `npm audit --omit=dev` (0 vulnerabilities), Supabase Security Advisor (0 lints). | **PASS** |

---

## 5. Known Limitations & Post-Deploy Manual Checklist

1. **Interactive Browser Walkthrough (Pending Manual Execution):** Because automated headless Chrome DevTools was unavailable on the host, please perform a quick interactive sign-in test in your browser at `https://bidal-admin-dashboard.vercel.app/login` using your Super Admin account to verify:
   - Login, session persistence across page refresh, and logout.
   - All dashboard tabs (`/`, `/users`, `/listings`, `/reports`, `/transactions`, `/notifications`, `/analytics`, `/settings`) on both desktop and mobile viewports in Light & Dark themes.
   - Vercel Runtime Logs (`https://vercel.com/omar-ad38/bidal-admin-dashboard/logs`) during navigation.
2. **Vercel Deployment Protection:** Currently enabled (`vercel_authentication`); if non-Vercel team members need to access the admin panel, turn off Deployment Protection for Production in Vercel Project Settings while relying on BIDAL's Supabase Auth + RBAC.
3. **Custom Domain (`admin.bidal.app`):** Pending domain registration/DNS configuration.
4. **Edge Rate Limiting:** Add Vercel Firewall / WAF rate limiting rules on `/login` and `/api/health` in Vercel Dashboard for production traffic hardening.

---

## 6. Backup & Rollback Procedure

### Application Rollback (Vercel — Instant, < 30s)
1. **Via Vercel Dashboard:** Open `omar-ad38/bidal-admin-dashboard` → Deployments → select the previous healthy deployment → click **Promote to Production**.
2. **Via Vercel CLI:**
   ```bash
   vercel rollback <previous-deployment-url> --scope omar-ad38
   ```

### Database Rollback
- All admin migrations (`20261226143000` through `20261226180000`) are 100% additive and preserve existing mobile tables and RLS policies.
- Supabase daily automated backups / Point-in-Time Recovery (if enabled on plan) protect production data; per-task SQL rollback scripts are documented in `docs/TASK_*_REPORT.md`.
