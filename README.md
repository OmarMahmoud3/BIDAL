# BIDAL (`بِدَال`)

Egyptian student marketplace for exchanging, buying, selling, and gifting used educational books and study supplies.

## Repository Architecture

```text
BIDAL/
├── mobile-app/        # Independent Expo / React Native mobile application (Android & iOS)
├── admin-dashboard/   # Independent Next.js App Router administration dashboard (Web)
├── supabase/          # Shared PostgreSQL SQL migrations & Supabase Edge Functions
└── docs/              # Architecture, build, and QA documentation
```

Both `mobile-app/` and `admin-dashboard/` are completely independent applications with isolated dependencies and build pipelines, communicating exclusively through the shared Supabase backend APIs (`crlskecxfavjcywlqspl`).

## Quick Start

### Mobile App (`mobile-app/`)

```bash
cd mobile-app
npm install
npm start
```

### Admin Dashboard (`admin-dashboard/`)

```bash
cd admin-dashboard
npm install
npm run dev
```

See [admin-dashboard/README.md](./admin-dashboard/README.md) and [docs/RELEASE_AND_BUILD.md](./docs/RELEASE_AND_BUILD.md) for full setup and build instructions.
