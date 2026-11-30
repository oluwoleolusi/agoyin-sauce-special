# Agoyin Sauce Special

Direct-to-consumer e-commerce website for Agoyin Sauce Special. React + TypeScript + Vite frontend (Netlify), Supabase backend (PostgreSQL, Auth, Storage, Edge Functions), Paystack payments.

- Specification: [`docs/MASTER_PLAN.md`](docs/MASTER_PLAN.md)
- Current status: [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md)
- Decisions waiting on the owner: [`docs/OWNER_DECISIONS_REQUIRED.md`](docs/OWNER_DECISIONS_REQUIRED.md)
- Before going live: [`docs/LAUNCH_CHECKLIST.md`](docs/LAUNCH_CHECKLIST.md)

## Requirements

- Node.js 22.12 or newer (CI uses Node 22, see `.nvmrc`)
- npm
- Optional: Docker, to run the full Supabase stack locally (`npx supabase start`)

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

With no environment variables, the site runs in **preview mode**:

- the catalogue comes from bundled data that mirrors the database seed;
- checkout, accounts and admin are disabled.

To connect a Supabase project, copy `.env.example` to `.env.local` and fill in the `VITE_` values. See [`docs/OPERATIONS.md`](docs/OPERATIONS.md) for the full setup (migrations, Edge Functions, Paystack, Netlify, first admin).

## Scripts

| Script                            | Purpose                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `npm run dev`                     | Start the dev server                                                              |
| `npm run build`                   | Type-check and build to `dist/`                                                   |
| `npm run preview`                 | Serve the production build locally                                                |
| `npm run typecheck`               | TypeScript checks (app, tooling, Supabase tests and shared function code)         |
| `npm run check:functions`         | Deno type-check of the Edge Function entry points                                 |
| `npm run lint` / `lint:fix`       | ESLint                                                                            |
| `npm run format` / `format:check` | Prettier                                                                          |
| `npm run test`                    | All tests (frontend, plus database and Edge Function tests on in-memory Postgres) |
| `npm run test:db`                 | Database and Edge Function tests only                                             |
| `npm run check`                   | Format, lint, typecheck, tests and build                                          |

## Assets

The owner-supplied logo and product photos are in `public/brand/` and `public/products/<product>/`, unaltered, and are served from the site root. See ARCHITECTURE.md ("Static assets").

## Environment and secrets

Only `VITE_`-prefixed variables reach the browser, and they are public. The Paystack secret key and the Resend API key are Supabase Edge Function secrets. The Supabase service-role key is injected by Supabase into functions and must never be copied into `.env` files, Netlify or Git. See `.env.example`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [Testing](docs/TESTING.md)
- [Operations](docs/OPERATIONS.md)
- [Decisions](docs/DECISIONS.md)
- [Project status](docs/PROJECT_STATUS.md)
- [Owner decisions required](docs/OWNER_DECISIONS_REQUIRED.md)
- [Selar product research](docs/SELAR_PRODUCT_RESEARCH.md)
- [Delivery rates](docs/DELIVERY_RATES.md)
- [Launch checklist](docs/LAUNCH_CHECKLIST.md)
- [Supabase readiness audit](docs/SUPABASE_READINESS_AUDIT.md)
- [Email setup](docs/EMAIL_SETUP.md)
- [Changelog](CHANGELOG.md)
