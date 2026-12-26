# BIDAL Admin Dashboard — Task 0 Environment & Project Foundation Report

**Date:** 2026-12-26  
**Scope:** Independent Next.js Admin Dashboard foundation inside `BIDAL/admin-dashboard/`, strictly isolated from the BIDAL Expo/React Native mobile application, with no management modules or database/RLS changes implemented yet.

---

## 1. Selected Technologies & Exact Installed Versions

| Category | Technology | Installed Version | Rationale |
|---|---|---|---|
| **Framework** | `next` (App Router) | `16.5.3` | Server Components by default, SSR cookie auth support, Route Handlers, production optimizations |
| **Runtime UI** | `react` / `react-dom` | `19.3.1` | Latest React runtime paired with Next.js 16 |
| **Language** | `typescript` (`strict: true`) | `^5` | Compile-time safety across server/client boundaries |
| **Styling** | `tailwindcss` + `@tailwindcss/turbopack` | `4.3.3` | Utility-first styling with CSS-variable design tokens and dark mode support |
| **UI Primitives** | `shadcn/ui` (`components.json`) + `@radix-ui/react-slot`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-separator` + `class-variance-authority`, `clsx`, `tailwind-merge` | `^1.5.5`, `^2.3.2`, `^1.2.5`, `^0.7.1`, `^2.1.1`, `^3.7.3` | Accessible, composable, RTL-friendly production primitives owned inside the repo |
| **Icons** | `lucide-react` | `^1.96.0` | Clean, consistent SVG iconography for SaaS admin interfaces |
| **Theming** | `next-themes` | `^0.4.6` | Hydration-safe Light/Dark mode switching via `.dark` class |
| **Backend / Auth** | `@supabase/supabase-js` + `@supabase/ssr` | `^2.121.0` / `^0.12.7` | Official Supabase client and SSR cookie-based session architecture for Next.js |
| **Charts** | `recharts` | `^3.11.3` | Composable React charts prepared for future Overview & Analytics tasks |
| **Forms & Validation** | `react-hook-form`, `zod`, `@hookform/resolvers` | `^7.94.0`, `^4.6.7`, `^7.0.29` | Performant forms with strict schema validation |
| **Client Server-State** | `@tanstack/react-query` | `^5.108.10` | Caching and mutations for interactive client views when server rendering alone is insufficient |
| **Notifications** | `sonner` | `^2.0.8` | Lightweight RTL-compatible toast notifications integrated with `next-themes` |
| **Tooling** | `eslint`, `eslint-config-next`, `prettier` | `^10`, `16.5.3`, `^3.10.3` | Automated linting and consistent code formatting |

**Host Runtime:** Node.js `v24.20.0`, npm `11.19.0`.

---

## 2. Created Directory Structure

```text
admin-dashboard/
├── public/
│   ├── branding/
│   │   └── bidal-icon.png
│   └── images/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── layout.tsx
│   │   │   └── login/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── api/health/route.ts
│   │   ├── globals.css
│   │   └── layout.tsx
│   ├── components/
│   │   ├── layout/ (breadcrumbs.tsx, dashboard-shell.tsx, header.tsx, page-header.tsx, sidebar.tsx, user-profile-menu.tsx)
│   │   ├── shared/ (providers.tsx, state-views.tsx, theme-toggle.tsx)
│   │   └── ui/ (badge.tsx, button.tsx, card.tsx, separator.tsx, skeleton.tsx, sonner.tsx)
│   ├── config/ (navigation.ts, site.ts)
│   ├── features/ (auth, overview, users, listings, reports, transactions, notifications, analytics, settings)
│   ├── hooks/
│   ├── lib/
│   │   ├── supabase/ (client.ts, env.ts, index.ts, proxy.ts, server.ts)
│   │   ├── utils/ (cn.ts, index.ts)
│   │   └── validations/
│   ├── proxy.ts
│   └── types/index.ts
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc
├── components.json
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── tsconfig.json
└── README.md
```

---

## 3. Files Created & Modified

### Created inside `admin-dashboard/`
- All project configuration, Supabase SSR modules, design tokens, `shadcn/ui` primitives, RTL dashboard shell components, placeholder overview and auth routes, health endpoint, and `admin-dashboard/README.md`.

### Minimal Isolation Updates in Root Repository (2 lines total)
- `tsconfig.json` — Added `"admin-dashboard"` to `"exclude"` so mobile `tsc --noEmit` stays isolated from the Next.js workspace.
- `eslint.config.js` — Added `'admin-dashboard/**'` to `ignores` so mobile `expo lint` stays isolated from the Next.js workspace.
- **Unchanged:** Root `package.json`, `package-lock.json`, `app.json`, `eas.json`, all mobile `app/` and `src/` files, all `supabase/migrations/`, RLS policies, Storage policies, and `.env`.

---

## 4. Supabase Integration Architecture

Connects to the existing BIDAL Supabase project (`crlskecxfavjcywlqspl`, `eu-west-1`) without creating a new project or modifying schema/RLS:

1. **Environment Guard (`src/lib/supabase/env.ts`):**
   - Reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Explicitly rejects `sb_secret_*` keys and non-HTTPS URLs.
   - Exposes `isSupabaseConfigured()` so the foundation shell and `/api/health` work safely before `.env.local` is populated.
2. **Browser Client (`src/lib/supabase/client.ts`):**
   - Uses `createBrowserClient` from `@supabase/ssr` with public credentials only; RLS remains enforced.
3. **Server Client (`src/lib/supabase/server.ts`):**
   - Uses `createServerClient` from `@supabase/ssr` with Next.js 16 `await cookies()` for Server Components, Server Actions, and Route Handlers.
4. **Session Refresh Proxy (`src/proxy.ts` + `src/lib/supabase/proxy.ts`):**
   - Uses Next.js 16's `proxy.ts` convention to refresh Supabase SSR auth cookies safely on incoming requests without granting admin access.

---

## 5. Environment Variable Documentation

- Template committed at `admin-dashboard/.env.example` with empty placeholders only:
  - `NEXT_PUBLIC_SUPABASE_URL=`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY=`
- `.env.local` is explicitly ignored in `admin-dashboard/.gitignore` while `!.env.example` remains tracked.
- No credentials were copied from the mobile `.env` file, and no secrets were printed or embedded.

---

## 6. Security Considerations & Future Authentication Plan

- **No fake admin login, no hardcoded credentials, no client-side role elevation, and no `service_role` key in the codebase.**
- **Planned Server-Side Authorization (Future Dedicated Security Task):**
  1. Introduce an authoritative database-backed admin role check (verified via Supabase PostgreSQL / RLS & reviewed SQL migration).
  2. Enforce server-side `supabase.auth.getUser()` + verified admin role lookup in `src/proxy.ts`, `(dashboard)/layout.tsx`, and every Server Action / Route Handler.
  3. Reject any non-admin authenticated BIDAL student account from accessing dashboard routes or administrative actions.
  4. Record audit logs for all sensitive administrative operations.

---

## 7. Local Startup Commands

```bash
cd admin-dashboard
npm install
cp .env.example .env.local
# Fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local
npm run dev
```

---

## 8. Validation Commands & Actual Results

| Scope | Command | Actual Result | Status |
|---|---|---|---|
| Dashboard Prettier | `cd admin-dashboard && npm run format:check` | `All matched files use Prettier code style!` | **PASS** |
| Dashboard TypeScript | `cd admin-dashboard && npm run typecheck` | 0 errors (`strict: true`) | **PASS** |
| Dashboard ESLint | `cd admin-dashboard && npm run lint` | 0 errors, 0 warnings | **PASS** |
| Dashboard Prod Build | `cd admin-dashboard && npm run build` | Compiled in `7.4s`, TypeScript finished in `9.3s`, `6/6` pages built, `ƒ Proxy (Middleware)` active | **PASS** |
| Live RTL & Routes | `GET /`, `GET /login`, `GET /api/health` on `next start -p 3099` | `/` HTTP `200` (`lang="ar"`, `dir="rtl"`), `/login` HTTP `200`, `/api/health` HTTP `200` (`{"status":"ok","app":"bidal-admin-dashboard","supabaseConfigured":false}`) | **PASS** |
| Visual Responsive QA | Headless Chrome screenshots (`1440×900` Desktop, `768×1024` Tablet) | Verified Arabic RTL sidebar on right at Desktop, collapsible drawer toggle at Tablet, IBM Plex Sans Arabic typography, BIDAL `#005454` teal palette, Light/Dark CSS variables configured via `next-themes` | **PASS** |
| Mobile App TypeScript | `npm run typecheck` (repo root) | 0 errors | **PASS** |
| Mobile App ESLint | `npm run lint` (repo root) | 0 errors, 0 warnings | **PASS** |
| Mobile App Expo Doctor | `npx expo-doctor` (repo root) | `20/20 checks passed. No issues detected!` | **PASS** |

---

## 9. Unresolved / Informational Items

1. **Turbopack Workspace Root Inference Notice:** During `next build`, Next.js logged an informational warning about multiple `package-lock.json` files (root mobile app vs `admin-dashboard`). This is expected in an isolated two-app repository without Turborepo/Nx and does not affect build output; `turbopack.root` can be pinned if desired in a future task.
2. **Dark Mode Visual Capture Note:** Headless Chrome `--force-dark-mode` rendered with `defaultTheme="light"` because `next-themes` defaults to light unless toggled via `ThemeToggle` or `defaultTheme="system"`. Both `:root` (Light) and `.dark` (Dark) CSS variable tokens and the interactive `ThemeToggle` (`useSyncExternalStore` + `setTheme`) are verified in code and compile cleanly.
3. **Git Safety:** No `git commit` or `git push` was executed. No database tables, RLS policies, or Storage policies were modified.
