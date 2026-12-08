# Stock alerts R2b: Alerts list on Home — local evidence

Recorded: 2026-12-08. Branch: `workstream-c/r2b-alerts-list`, based on `main` at
the merge of PR #121 (decision 0015). Step R2b of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r2--low-stock-and-run-out-alerts),
following the owner's choices in [decision 0015](decisions/0015-stock-alerts.md).
The owner approved it on a local preview, including showing the 5 most pressing
alerts with "Show all" for the rest. No migration. Local evidence only.

## What changed

- **Projection** ([calculation](../src/lib/stock-alerts.ts)): days left = what
  Pantrack thinks is on hand ÷ the measured everyday use of the restocking
  suggestions (R1e). The supplier with the soonest delivery decides (ties: the
  shorter regular cycle, then the name). **Urgent** when days left < its delivery
  days; **Running low** when days left < delivery days + days between orders.
  No projection without stock on hand (Stock and To do already show it as out),
  measured use or a delivery schedule. Wording gives a likely day ("Will
  probably run out by Thursday"), never a claim that it is empty.
- **Reader** ([alerts](../src/lib/d1-stock-alerts.ts)): reuses the suggestions'
  reader, which now also returns every valid delivery schedule per product
  ([levels](../src/lib/d1-stock-levels.ts), additive field `schedules`). One
  alert per product; an open "We ran out" report outranks a projection. Removed
  products are left out. Counts products with stock but no forecast. Reads only:
  nothing is stored, and alerts go away by themselves when records change.
- **Route** ([GET /api/inventory/alerts](../src/app/api/inventory/alerts/route.ts)):
  family `stock-alerts` needs `operate`
  ([authorization](../src/lib/authorization.ts)): managers and the owner read
  alerts; Staff, other cafés and signed-out requests are refused. Needs exact
  stock, like the other stock routes. No prices, costs or reporter details.
- **Home** ([Alerts box](../src/components/workspace/stock-alerts.tsx),
  [Home](../src/components/workspace/home-panel.tsx)): an **Alerts** box above
  To do with each product, a label (Ran out, Urgent, Running low), one line, a
  short reason with the supplier and delivery days, and **Review** (Stock) or
  **Order** (New order). The 5 most pressing show, then **Show all N** /
  **Show fewer**. "No forecast yet for N products · needs counts and delivery
  days" when some can't be projected. "Review run-out reports" leaves To do
  when alerts load, so it isn't listed twice.
- **Menu** ([workspace](../src/components/workspace/workspace.tsx)): the alert
  count beside Home; a red dot on Home when the menu is folded to icons; a
  number on Home in the phone tab bar. Screen readers hear "Home, 3 alerts".

## Tests

- [`tests/stock-alerts.mjs`](../tests/stock-alerts.mjs) (new): urgent before
  the delivery, running low before the next order, none once the next order is
  covered; several suppliers (soonest decides, ties); same-day delivery; no
  stock, no use, no schedule or bad numbers give no projection; wording (today,
  tomorrow, weekday, date). On a database built from every migration with three
  weeks of history: ran out, urgent and running low in that order; the soonest
  of two suppliers; a removed product's report is hidden; "no forecast" count;
  reading changes no stored rows; another café gets nothing; dismissing reports
  and a delivery clear the alerts. Route: signed out 401, another café 403,
  Staff 403, manager and owner 200 with `private, no-store`, no price, cost or
  reporter fields; 404 without exact stock.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs): the new route at all
  three levels.
- [`pnpm access:check`](../scripts/cafe-access-check.mjs): on the built site,
  Home's Alerts box says "Nothing will run out soon."; a "We ran out" report for
  Whole milk shows as **Ran out** with **Review** and the menu reads "Home, 1
  alert"; dismissing it clears it; a tablet at Manager level reads alerts and at
  Staff level is refused.
- Local preview walk-through (example café, three weeks of history): 10 alerts,
  5 shown then all 10; Order opens New order; desktop, folded menu and phone
  widths checked.

## Results

All run in this worktree on 2026-12-08 with the change staged and unchanged
during the run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (215 test suites) |
| `pnpm db:check` | passed (63 migrations match the schema and apply fresh) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (no new migration) |
| `pnpm test:local` | passed |
| `pnpm a8:check:browser` | passed on a re-run; the first run stopped with "database is locked" when the check's own setup wrote to its local database, with the source unchanged between runs |
| `pnpm headers:check` | passed |
| `pnpm addresses:check` | passed |
| `pnpm products:check` | passed |
| `pnpm access:check` | passed (with the new alerts steps) |
| `pnpm switch:check` | passed |
| `pnpm sales:check` | passed |

## Rollback

Code only: revert this change. Nothing is stored, so there is nothing to undo
in the database.

## Next

R2c, the daily and urgent email, once the domain and an email service are set
up and the owner gives the go-ahead (decision 0015).
