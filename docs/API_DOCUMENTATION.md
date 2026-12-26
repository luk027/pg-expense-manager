# API reference

- **Live:** `https://pg-expense-manager-api.luqman-gohil-pro.workers.dev`
- **Local:** `http://localhost:8787`
- JSON in and out. Amounts are integer paise. Months are `YYYY-MM`, dates `YYYY-MM-DD`, in IST.
- Send `Authorization: Bearer <token>` on everything except register, login and health.
- Errors are `{ "error": "message" }` with 400 (bad input), 401 (sign in again), 403 (not allowed), 404, or 409 (conflicts with what's there now).

Room paths below start with `/api/rooms/:roomId`. You must be in the room. A closed room allows reading only.

## Sign-in

| Method and path | Body | Notes |
|---|---|---|
| `POST /api/auth/register` | `name, email, password` | Password of 8 to 72 characters. Returns `token, user` |
| `POST /api/auth/login` | `email, password` | Returns `token, user` |
| `GET /api/auth/session` | | Returns `user` |
| `POST /api/auth/logout` | | Ends this session |
| `PUT /api/users/push-token` | `token` | Expo push token for this phone |
| `GET /api/health` | | Version and database status |

## Rooms

| Method and path | Who | Body |
|---|---|---|
| `GET /api/rooms/current` | Anyone | Returns the room, members, categories and your roles, or `hasRoom: false` with any `pendingRequest` |
| `POST /api/rooms` | Anyone without a room | `name, monthlyRentPaise, settlementDay?` |
| `POST /api/rooms/join` | Anyone without a room | `token` |
| `PATCH /` | Admin | `name?, settlementDay?, notificationsEnabled?` |
| `GET /rent/history` | Member | |
| `POST /rent` | Admin | `newRentPaise, effectivePeriod, reason?` |
| `POST /invite` | Admin | Returns `token, inviteUrl, expiresAt` (7 days) |
| `POST /members/:memberId/approve` | Admin | |
| `POST /members/:memberId/remove` | Admin | Also declines a request |
| `POST /leave` | Member | Also withdraws your own request |
| `POST /transfer-admin` | Admin | `newAdminUserId` |
| `PATCH /collector` | Admin | `collectorUserId` |
| `GET /close-check` | Admin | What is still unpaid or unsettled |
| `POST /close` | Admin | `force?` is needed if anything is unsettled |
| `POST /reopen` | Admin | |

`settlementDay` is 1 to 31. 31 means the last day of the month.

## Expenses and categories

| Method and path | Who | Notes |
|---|---|---|
| `GET /expenses?period&categoryId&page&limit` | Member | |
| `GET /expenses/:id` | Member | Includes each person's share |
| `POST /expenses` | Member | `name, amountPaise, categoryId, paidByUserId, expenseDate, settlementPreference?, billingPeriodStart?, billingPeriodEnd?` |
| `PATCH /expenses/:id` | Member | Any of the same fields |
| `DELETE /expenses/:id` | Member | |
| `GET /categories` | Member | |
| `POST /categories` | Admin | `name` |
| `PATCH /categories/:id` | Admin | `name?, isActive?` |
| `DELETE /categories/:id` | Admin | Disables it instead if it is a default or has expenses |

`settlementPreference` is `monthly` or `immediate`. The Rent category can't be used for expenses.

## Settlements

| Method and path | Notes |
|---|---|
| `GET /settlements` | Finalized ones, plus drafts for this month and any older open month |
| `GET /settlements/:period` | Totals, everyone's share, statement lines, money collected and landlord rent |
| `GET /settlements/by-id/:id` | The same for one settlement, including separate ones |
| `POST /settlements/:period/finalize` | Any member. Not before the month starts |
| `GET /balances` | Unpaid balances and credits per person |

A share's `status` is `estimate`, `due`, `awaiting`, `paid`, `settled`, `credit` or `carried`.

## Payments

| Method and path | Who | Body |
|---|---|---|
| `GET /payments` | Member | Returns `payments` and `landlordPayments` |
| `POST /payments` | Member | `settlementId, method, idempotencyKey, amountPaise?` |
| `POST /payments` with `payerUserId` | Collector | Records a payment from someone who left, or paying back a credit |
| `POST /payments/:id/confirm` | Collector | |
| `POST /payments/:id/cancel` | Payer | Before it is confirmed |
| `POST /payments/:id/reverse` | Collector | `reason` |
| `POST /landlord-payments` | Collector | `period, amountPaise, method, paidOn?` |

`method` is `upi` or `cash`. The server works out the amount. If you send `amountPaise`, it must match, which catches a balance that changed while the screen was open. Money paid back to a roommate has a negative amount. The collector's own payments are confirmed straight away.

## Water and cleaning

| Method and path | Who | Body |
|---|---|---|
| `GET /services/configs` | Member | Current prices and history |
| `PUT /services/configs` | Admin | `serviceType (water or cleaner), pricePaise, effectiveFrom` |
| `GET /water-deliveries?period&date` | Member | |
| `POST /water-deliveries` | Member | `idempotencyKey, deliveryDate?, deliveryTime?` (now by default) |
| `POST /water-deliveries/bulk` | Member | `idempotencyKey, entries: [{ deliveryDate, deliveryTime }]` |
| `DELETE /water-deliveries/:id` | Member | |

## Reports, activity and notifications

| Method and path | Notes |
|---|---|
| `GET /reports/monthly?period` | Spending by category and payer in a calendar month, plus that month's settlement |
| `GET /reports/comparison?basePeriod&comparePeriod` | |
| `GET /reports/overview` | Last six months |
| `GET /activity?filter&page&limit` | `filter`: expenses, payments, settlements, water or room |
| `GET /notifications` | Your latest 50, with `unreadCount` |
| `POST /notifications/read` | `ids?`. All of them if left out |
