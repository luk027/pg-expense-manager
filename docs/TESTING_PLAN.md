# Testing

## API

```bash
cd apps/api && npm test
```

Tests call the real routes on an in-process Postgres with the real migrations. They need no server or network, and never touch your database.

| File | Covers |
|---|---|
| `settlement-engine.test.ts` | Splitting, rounding, membership rules |
| `settlements.test.ts` | The PRD's October/November example, late bills, carry-forward, corrections, separate settlements, exact totals over several months |
| `payments.test.ts` | Send, confirm, cancel, reverse, pay back, duplicates, landlord payments |
| `auth.test.ts` | Passwords, sessions, old demo tokens refused, data kept after a restart |
| `rooms.test.ts` | Access between rooms, joining and leaving, closing, water, categories, notifications, reports |

## App

```bash
cd apps/mobile && npm run typecheck && npm run lint && npm run doctor
```

There are no automated app tests yet. To try it without touching the real database, run `npm run api:local` from the root and create an account.

## Check on a real phone before each release

- [ ] Sign in, close the app fully, reopen: still signed in
- [ ] Open an invite link while signed out, then sign in: the join screen opens with the code filled in
- [ ] Push notification arrives, and tapping it opens the right screen, including when the app was closed
- [ ] Date and time pickers, vibration, Back button and back gesture
- [ ] Light and dark mode, and the largest system font size
- [ ] Aeroplane mode: a clear message, and nothing marked as saved
