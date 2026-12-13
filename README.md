# PortfolioHub

PortfolioHub is a web app for managing organizations, portfolios and portfolio items: phases, custom fields, stakeholders and roles, a roadmap planner, and controlling (FTE and cost planning).

It is built with Next.js and a PostgreSQL database you run yourself. There is no hosted version. Clone the repository and run it on your own machine or server.

## Requirements

- Node.js `^22.23.4`, `^24.22.1` or `>=26.12.1` (see `engines` in `package.json`)
- PostgreSQL 13 or newer, and a database plus user the app can connect to

## Setup

1. Create a database and user, for example:

   ```sql
   CREATE USER portfoliohub WITH PASSWORD 'choose-a-password';
   CREATE DATABASE portfoliohub OWNER portfoliohub;
   ```

2. Configure the connection string:

   ```bash
   cp .env.example .env.local
   # edit DATABASE_URL in .env.local
   ```

   A `DATABASE_URL` set in the process environment (systemd unit, container, shell) takes precedence over `.env.local`.

3. Install dependencies and create the schema:

   ```bash
   npm install
   npm run db:migrate
   ```

   `db:migrate` applies every file in `db/migrations` that has not run yet and records it in the `schema_migrations` table. Run it again after pulling updates.

The database starts empty: there are no demo users or default credentials. Open the app and register the first account on the start page.

## Running

Development, with hot reload on http://localhost:3000:

```bash
npm run dev
```

Production:

```bash
npm run build
npm run start            # listens on port 3000; use PORT=8080 npm run start to change it
```

Keep `npm run start` running with whatever you normally use for long-running processes (systemd, pm2, a container, …).

## Exposing it on a network

- **Use HTTPS.** Put the app behind a reverse proxy that terminates TLS (Caddy, nginx, Traefik, …) and forwards to port 3000. The session cookie is only marked `Secure` when the request arrives over HTTPS, which the app detects from the proxy's `X-Forwarded-Proto: https` header, so make sure the proxy sets it.
- **Signup is open.** Anyone who can reach the app can register an account. Users only see organizations they create or are added to, but if the instance should be private, restrict access at the network or proxy level (VPN, IP allowlist, proxy auth).
- Sessions last 30 days and are stored in the `sessions` table; logging out deletes the session.

## Development

```bash
npm run lint             # ESLint
npx tsc --noEmit         # type check (npm run build also fails on type errors)
```

Schema changes go into a new numbered file in `db/migrations/`; never edit a migration that has already been applied. Access rules for the generic data API live in `app/api/db/route.ts`.

## License

[PolyForm Noncommercial 1.0.0](LICENSE) — free for personal, non-commercial use: clone it, run it, and change it to fit your own needs. Commercial use (including selling it or offering it as a hosted service/SaaS) is not permitted without a separate commercial license — reach out to [@akaRufus](https://github.com/akaRufus) if you are interested.
