# API

Hono on Cloudflare Workers, Drizzle ORM and Neon Postgres.

```bash
npm install
npm run dev:local          # in-memory Postgres with demo data, no setup
cp .env.example .env       # then set DATABASE_URL
npm run dev                # Node server using that database
npm test                   # uses an in-memory Postgres, never your database
npm run typecheck
```

| Folder | Contains |
|---|---|
| `src/app.ts` | Builds the app: database per request, sign-in check, routes, error handling |
| `src/routes` | One file per area. Checks input and permissions, runs the transaction |
| `src/services` | Rules shared by routes. `settlement-engine.ts` is pure maths; `settlement-service.ts` reads and saves |
| `src/db` | Schema and migrations |
| `src/local` | Local database and demo data. Not part of the deployed Worker |

## Rules to keep

- Money is integer paise. Shares always add up to the total.
- Anything that changes money or membership runs in a transaction that starts with `lockOpenRoom`, and logs its activity in the same transaction.
- Finalized settlements never change. Corrections go to the next one.
- Every room route starts with `requireRoom`.

## Changing the database

Edit `src/db/schema.ts`, run `npm run db:generate -- --name what_changed`, read the SQL, run the tests, then `npm run db:migrate`. Don't use `drizzle-kit push`: it leaves no migration history.
