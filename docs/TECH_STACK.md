# Technology stack

What the code uses today. [PG_Expense_Manager_Tech_Stack.md](PG_Expense_Manager_Tech_Stack.md) is the original plan.

## API (`apps/api`)

| Area | Technology |
|---|---|
| Runtime | Cloudflare Workers with `nodejs_compat`. Node for local development |
| Framework | Hono 4 |
| Validation | Zod |
| Database | Neon Postgres through `postgres.js` and Drizzle ORM |
| Migrations | drizzle-kit |
| Sign-in | Own implementation: bcrypt passwords, hashed session tokens |
| Push | Expo push service |
| Tests | Vitest on PGlite (Postgres running inside the test process) |

## Mobile (`apps/mobile`)

| Area | Technology |
|---|---|
| Framework | Expo SDK 58, React Native, TypeScript |
| Navigation | Expo Router |
| Server data | TanStack Query |
| Styling | React Native StyleSheet with tokens in `lib/tokens.ts` |
| Motion | Reanimated |
| Icons, font | Material Community Icons, Google Sans |
| Storage | expo-secure-store on phones, AsyncStorage on the web |
| Builds | EAS Build. GitHub Actions publishes APKs |

## Planned but not used

Better Auth, Hyperdrive, NativeWind, Turborepo, pnpm, `@pg/shared` and Sentry appear in the original plan. None of them are in the project.
