# BIDAL Admin Dashboard (`لوحة تحكم بِدَال`)

Independent Next.js (App Router) administration web application for the **BIDAL (بِدَال)** Egyptian student marketplace. Shares the existing BIDAL Supabase project (`crlskecxfavjcywlqspl`, `eu-west-1`) while remaining completely isolated from the Expo/React Native mobile codebase.

## Prerequisites

- **Node.js:** `>= 20.9` (verified on `v24.20.0`)
- **npm:** `>= 10` (verified on `11.19.0`)

## Installation

```bash
cd admin-dashboard
npm install
```

## Environment Setup

1. Copy the template file:

```bash
cp .env.example .env.local
```

2. Populate `.env.local` with the public values from the existing BIDAL Supabase project:

```env
NEXT_PUBLIC_SUPABASE_URL=https://crlskecxfavjcywlqspl.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-publishable-or-anon-key>
```

> **Security Warning:** Never put `service_role` / `sb_secret_*` keys, database passwords, SMTP credentials, or private signing keys in `.env.local` under `NEXT_PUBLIC_*`. `.env.local` is excluded from Git via `.gitignore`.

## Development & Quality Scripts

```bash
# Start local development server (http://localhost:3000)
npm run dev

# Run TypeScript strict typecheck
npm run typecheck

# Run ESLint
npm run lint

# Format files with Prettier
npm run format

# Verify Prettier formatting
npm run format:check

# Build for production
npm run build

# Start production server
npm run start
```

## Project Structure

- `src/app/` — Next.js App Router layouts, `(auth)` and `(dashboard)` route groups, and `/api/health`
- `src/components/ui/` — Reusable `shadcn/ui` primitives (`Button`, `Card`, `Badge`, `Skeleton`, `Separator`, `Toaster`)
- `src/components/layout/` — Responsive Arabic RTL shell (`DashboardShell`, `Sidebar`, `Header`, `Breadcrumbs`, `PageHeader`, `UserProfileMenu`)
- `src/components/shared/` — `AppProviders` (`ThemeProvider` + `QueryClientProvider`), `ThemeToggle`, `LoadingState`, `EmptyState`, `ErrorState`
- `src/features/` — Feature-based module folders prepared for future tasks (`auth`, `overview`, `users`, `listings`, `reports`, `transactions`, `notifications`, `analytics`, `settings`)
- `src/lib/supabase/` — Isolated browser (`client.ts`), server (`server.ts`), proxy (`proxy.ts`), and env validation (`env.ts`) modules
- `src/config/` — Site metadata and navigation configuration
