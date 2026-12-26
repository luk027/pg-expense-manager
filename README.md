# PG Expense Manager

Shared expenses, rent and settlements for roommates in a PG or flat.

| Folder | What it is |
|---|---|
| [`apps/api`](apps/api/README.md) | Backend: Hono on Cloudflare Workers with Neon Postgres |
| [`apps/mobile`](apps/mobile/README.md) | App: Expo (Android, iOS and web) |
| [`docs`](docs/) | Product rules, API, database, deployment and design |

The two apps are separate projects. Each has its own `package.json`, lockfile and `node_modules`, and they only talk over HTTP. The root `package.json` has shortcuts and no dependencies.

## Try it without a database

```bash
npm run install:all
npm run api:local     # terminal 1: API with an empty database on port 8787
npm run mobile        # terminal 2: Expo dev server
```

Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to an address your phone can reach, such as `http://192.168.1.20:8787`. Then create an account in the app. Everything is erased when the API stops.

## Shortcuts

| Command | Does |
|---|---|
| `npm run api` | API using the database in `apps/api/.env` |
| `npm run api:local` | API with an empty in-memory database |
| `npm run mobile` | Expo dev server |
| `npm run test:api` | API tests |
| `npm run typecheck` | Typecheck both apps |
