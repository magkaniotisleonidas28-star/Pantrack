# Expiry R3b: "Keeps for N days" and delivery dates — local evidence

Recorded: 2026-12-08. Branch: `workstream-c/r3b-keeps-for`, based on `main` at
the merge of PR #123 (decision 0016). Step R3b of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r3--expiry-dates-and-reminders),
following the owner's choices in [decision 0016](decisions/0016-expiry-dates.md).
The owner approved it on a local preview. Migration 0063. Local evidence only.

## What changed

- **Setting** ([product schema](../src/app/api/workspace/route.ts),
  [type](../src/lib/pantry.ts)): a product may carry `keepsForDays`, a whole
  number from 1 to 730. Unset means the product has no dates and behaves as
  before. It is saved with the product through the existing product save, which
  only managers and the owner may use; Staff still receive products without
  prices, and now see the setting (for the tablet list in R3d).
- **Product panel** ([Keeps for line](../src/components/workspace/keeps-for-line.tsx),
  [panel](../src/components/workspace/product-panel.tsx)): a **Keeps for** line
  under Count and Receive: "7 days after delivery" with **Change**, or **Not
  tracked** with **Set**. Editing asks "Days it keeps after delivery" with the
  hint "Dates start with the next delivery", and offers **Stop tracking** when
  set. Staff don't use this panel; their list comes in R3d.
- **Receive** ([form](../src/components/workspace/stock-entry.tsx),
  [request](../src/components/workspace/stock-entry-model.ts)): for a product
  that keeps for N days, a **Use by** section shows the date worked out from the
  delivery's local day + N ("Keeps 7 days · Dec 15"). **Package shows a
  different date** lets the person type the printed date instead; it must be on
  or after the delivery day and within 3 years. Receiving by containers and by
  an exact total both send the date. The date is part of the saved request, so a
  retried save sends the same date.
- **Dates** ([rules](../src/lib/delivery-dates.ts),
  [saving](../src/lib/d1-delivery-dates.ts), [route](../src/app/api/inventory/route.ts),
  [package entry](../src/lib/d1-stock-pack.ts)): every delivery goes through one
  check. The server reads the product's setting and refuses a delivery without a
  date when the product keeps for N days, or with one when it doesn't ("Refresh"
  messages, nothing saved). It checks a worked-out date against the delivery
  time (the day either side, since it knows UTC and not the café's own day) and
  a typed date for being a real date, not before the delivery and within 3
  years. A date goes only with a delivery. The date's insert joins the
  delivery's batch, guarded by the same stock version as the delivery's own
  event, so both are saved or neither. A retry of a saved delivery is
  recognised by its event and adds nothing; afterwards the saved date is
  compared with the request, so the same reference with a different date is
  refused. The person who recorded it is kept with the date.
- **Table** ([migration 0063](../drizzle/0063_delivery_dates.sql),
  [schema](../src/db/schema.ts)): `inventory_delivery_dates`, one row per
  delivery event (`movement:<operation id>`): product, use-by day, source
  (`calculated` or `printed`), the N used, who recorded it and when. Checks on
  the source, the day's shape and N; triggers keep rows as recorded (no update,
  no delete). An index by product and day serves the reminders in R3c.

Not in this step: reminders (R3c) and the tablet list (R3d). Deliveries
received against a supplier order inside the AI cart preview (switched off) get
no date yet; the reminders will treat their stock as undated.

## Tests

- [`tests/delivery-dates.mjs`](../tests/delivery-dates.mjs) (new):
  - Date rules: real days, adding days across a year, the local day + N,
    typed-date limits, and the server's day-either-side check.
  - On a database built from every migration, through the inventory route:
    - a manager receives cases of milk and the date is saved with the delivery;
    - sending it again saves nothing more;
    - the same reference with another date is refused and the first date stays;
    - an exact total with a typed date is saved as `printed`.
  - Refused dates save neither the date nor the delivery: before the delivery,
    over 3 years, a worked-out date that doesn't match, not a date, a missing
    date, a date for a product that isn't tracked, and a date on an incoming
    update. Cups without the setting are received with no date.
  - The batch: when the rest of the batch fails, the date is rolled back; with a
    stale stock version, no date is written and the save reports a conflict.
  - A retry still succeeds after the setting was cleared. Rows can't be changed
    or deleted.
  - Levels for receiving: Staff 403, signed out 401, another café 403, with
    nothing saved.
  - The setting: the manager and the owner set and clear it; 0, 731, 2.5 and
    "7" are refused; Staff 403, another café 403, signed out 401, unchanged.
    Staff read it, without the price.
- Local preview walk-through (the alerts example café, on this branch with
  migration 0063 applied by Wrangler): Whole milk showed "Not tracked", **Set**
  saved 7 days, and Receive showed "Use by · Keeps 7 days · Dec 15" and the
  typed-date field. Saving one gallon stored use-by 2026-12-15 (`calculated`,
  7 days) joined to its receive event.

## Results

All run in this worktree on 2026-12-08 with the change staged and unchanged
during the run (the preview switches were on except where noted):

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (216 test suites) |
| `pnpm db:check` | passed (64 migrations match the schema and apply fresh) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed: Wrangler applied 0063; the table, its index and both triggers are in the local database, each trigger whole |
| `pnpm test:local` | passed with the main checkout's settings; a first run with the preview switches on stopped at its "PO drafts default off" step, as expected for those switches |
| `pnpm products:check` | passed (product panel: remove, samples, restore, New order) |
| `pnpm a8:check:browser` | passed |

`pnpm lint` reports errors only in files this change doesn't touch (worker
scripts and the sign-in form); the changed files have no errors.

## Rollback

Revert the code: deliveries are then saved without dates, and the stored
`keepsForDays` values are ignored. Migration 0063 only adds a table; leave it in
place (a later migration can drop it if R3 is abandoned). No existing data is
changed.

## Next

R3c: "Use soon" and "Expired" in Alerts for what's left of each dated delivery
(oldest used first), each with Record as waste.
