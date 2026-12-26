# Application architecture

```
Expo app  ──HTTPS + bearer token──▶  Hono API on Cloudflare Workers  ──TCP──▶  Neon Postgres
    ▲                                              │
    └──────────── Expo push service ◀──────────────┘
```

## Two separate projects

`apps/api` and `apps/mobile` share a Git repository and nothing else. Each installs, tests and deploys on its own. There is no workspace, shared package or build tool above them. The contract between them is [API_DOCUMENTATION.md](API_DOCUMENTATION.md); the app's copy of the response types is `apps/mobile/lib/types.ts`.

See [apps/api/README.md](../apps/api/README.md) and [apps/mobile/README.md](../apps/mobile/README.md) for folder layouts.

## API

- **One database connection per request.** Workers can't use a socket opened by another request. Node (`npm run dev`) shares a pool.
- **Room lock.** Every change to money or membership locks the room row first, so two people can't finalize, pay or edit at the same moment and end up with wrong totals.
- **Audit log.** The activity entry is written in the same transaction as the change.
- **Push messages** go out after the transaction commits. A failed push never fails the action.
- **Errors** are `{ "error": "message" }`, written to be shown to the user.

## Sign-in

Passwords are hashed with bcrypt. Signing in returns a random token; the database stores only its SHA-256 hash, valid for 90 days. The app keeps the token in the phone's secure storage and sends it as `Authorization: Bearer`.

## How settlements work

The settlement for month **M** contains:

| Part | Split between |
|---|---|
| Rent for M | Everyone who lived there at any time in M |
| Expenses, water and cleaning of M-1 | Everyone living there at the end of M-1 |
| Unpaid balances and credits from earlier | The person they belong to |
| Corrections to settled items | The people in the original split |

- An item stores both the month it belongs to (`expense_period`) and the settlement that collects it (`settlement_period`). A late bill moves to the next settlement that is still open.
- Until it is finalized, a settlement is calculated on every read. Finalizing saves the statement and each person's amount for good.
- Editing or deleting a settled item adds a correction for the difference to the next open settlement.
- Water and cleaning have no payer. The collector collects them with the rent and pays the supplier.
- "Settle right away" creates a separate settlement for that one expense. It can be edited freely until someone pays.
- An unpaid balance moves to the next settlement when that one is finalized, and can no longer be paid on the old one. A payment waiting for confirmation stays where it is.
- A credit is cleared when the collector records paying it back, or it carries over.

## App

- TanStack Query holds server data. It refreshes when the app returns to the front, when a push arrives, and after every change.
- Expo Router's protected routes decide which screens exist: signed out, signed in without a room, or in a room.
