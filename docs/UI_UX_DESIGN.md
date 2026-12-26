# UI/UX design

## 1. Design system

Material 3 Expressive, the style of current Android versions, in the brand blue. It looks the same on Android and iOS and follows the phone's light or dark mode. [The first design guide](PG%20Expense%20Manager%20UI%20Design%20Guide.md) is kept for its principles; where it differs, this file is right.

1. **One loud element.** The blue balance card. Lime appears only on its pay button and in the app icon.
2. **Grouped surfaces.** Related rows sit 3px apart with large outer corners. No borders or shadows.
3. **Shape shows touch.** Buttons change shape when pressed. This is off when the phone asks for reduced motion.
4. **Colour means something.** Green is settled, red is owed, amber is waiting. Always with an icon and a word.
5. **Say it in words.** "You owe ₹4,200", not "-₹4,200".

Tokens are in `apps/mobile/lib/tokens.ts` and components in `apps/mobile/components/ui`. Every text and background pair meets WCAG AA contrast in both themes. Touch targets are at least 48dp, except filter chips, which are 40dp with extra touch area.

## 2. Navigation Structure

**Bottom Tab Navigation** (5 tabs, labels always visible, active pill indicator):

```
┌──────┬──────────┬──────────┬────────────┬──────┐
│ Home │ Calendar │ Expenses │   Settle   │ Room │
└──────┴──────────┴──────────┴────────────┴──────┘
```

## 3. Screen Map

### Auth Flow
- **Login Screen** — Email + password, link to register
- **Register Screen** — Name, email, password
- **Welcome** — Create a room or join with an invite, or wait for approval

### Home Tab
- Greeting with room name
- Hero card: "You owe ₹X" / "You get ₹X" with Pay button
- Two-up cards: month's room expenses, rent status
- Roommate payment status list (avatars + status pills)
- Quick actions: Add Expense, Water Delivery, Payments, Report

### Calendar Tab
- Monthly grid. Days with spending are filled and show the amount
- Horizontal filter chip row
- Selected date's expenses listed below
- Water shows "2 deliveries, ₹80"

### Expenses Tab
- Expense list grouped by date
- Floating action button (FAB) to add expense
- Sticky month switcher at top
- Each item: name, amount, category badge, paid by

### Settlement Tab
- Statement card: rent, previous expenses, carried forward, your share, paid, remaining
- Collection progress bar
- Payment history list
- Finalize Settlement button

### Room Tab
- Roommates section (list with roles, status)
- Rent & Services section
- Categories section
- Notifications toggle
- Activity History section
- Room Settings (admin only)

### Modal Screens
- **Add Expense** — Bottom sheet or full screen: name, amount, category, paid by, date, settlement preference
- **Water Delivery** — Quick tap with delivery time; backdated option
- **Payment** — Mark as sent (amount auto-filled, select UPI/Cash)
- **Confirm Payment** — Collector confirms receipt
- **Invite Roommate** — Generate and share invite link

## 4. Components

`Screen`, `Group`, `ListItem`, `Card`, `DataRow`, `Button`, `IconButton`, `Chips`, `Segmented`, `MonthSwitcher`, `TextField`, `AmountField`, `DateField`, `TimeField`, `SwitchRow`, `Pill`, `Avatar`, `Banner`, `EmptyState`, `Skeleton`, `QueryView` and `ProgressBar`. Snackbars and dialogs come from `useFeedback()`.

Charts use one colour, because they show amounts rather than categories.

## 5. States to Design

Every screen must handle:
- ✅ **Loaded** — Normal data display
- ⏳ **Loading** — Skeleton shimmer
- 📭 **Empty** — Friendly message + action ("No expenses this month. Add the first one.")
- ❌ **Error** — Error message + retry button
- 🔄 **Refreshing** — Pull-to-refresh indicator
- 📡 **Offline** — Offline notice banner

## 6. Money Display Rules

- Indian grouping: ₹1,24,800 via `Intl.NumberFormat('en-IN')`
- Tabular nums: `fontVariant: ['tabular-nums']`
- Decimals only when non-zero (₹250 not ₹250.00, but ₹250.50 when applicable)
- Semantic text: "You owe ₹4,200" not just "-₹4,200"
- Color: red for owed, green for settled/receivable, default for neutral
