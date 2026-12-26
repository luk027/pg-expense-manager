# Progress

**Status:** version 2.0 is on the branch `refactor/split-api-mobile`. The API is live; the app still needs a new build.

| Area | State |
|---|---|
| Sign-in, rooms, invites, roles | Done, tested |
| Expenses, categories, water, cleaning | Done, tested |
| Settlements, corrections, carry-forward, separate settlements | Done, tested |
| Payments, pay back, landlord payments | Done, tested |
| Reports, activity, notification list | Done, tested |
| App screens in light and dark | Done, checked in a browser at phone size |
| Push notifications, native pickers, vibration, secure storage | Written, **needs a check on a real phone** |
| Neon database | Migrated on 2026-12-26 |
| API release | Version 2.0.0 live since 2026-12-26 |
| App release | **To do**, see [DEPLOYMENT.md](DEPLOYMENT.md) |

An earlier version of this page said all phases were complete. The 1.0 API kept everything except names and emails in memory, so data was lost on every restart. See the [changelog](CHANGELOG.md).

## Ideas for later

- Password reset by email
- Limit on repeated sign-in attempts
- GitHub Actions checks on every pull request
- Error reporting such as Sentry
- Automated app tests
