# PortfolioHub – Claude Code Instructions

## Project

Next.js 16 app with a self-hosted PostgreSQL database, email/password session auth, and a Radix UI / Tailwind component library. The app manages portfolios and organizations for a logged-in user.

## Commands

- `npm install` – install dependencies
- `npm run dev` – dev server on port 3000
- `npm run db:migrate` – apply pending migrations from `db/migrations`
- `npm run lint` and `npx tsc --noEmit` – lint and type-check; `npm run build` fails on type errors

## Environment Variables

Required in `.env.local` (never committed):
- `DATABASE_URL` – Postgres connection string, e.g. `postgresql://user:password@127.0.0.1:5432/portfoliohub`

## Database

- Schema lives in `db/migrations/*.sql`; apply new ones with `npm run db:migrate` (tracked in `schema_migrations`). Add changes as a new numbered file, never edit an applied one.
- Client components query through `createClient()` from `@/lib/db/client` (`db.from("table").select().eq(...)`, `db.auth.getUser()`, …). Requests go to `app/api/db/route.ts`.
- Access control is in `app/api/db/route.ts`: every table must be registered in `TABLE_SCOPES` with the column linking it to its parent, so rows are only visible through organizations the user is a member of. `created_by` is always set server-side.
- Auth: `app/api/auth/[action]/route.ts` (signup/login/logout/user) with scrypt password hashes and hashed session tokens in the `sessions` table (`lib/server/auth.ts`).
