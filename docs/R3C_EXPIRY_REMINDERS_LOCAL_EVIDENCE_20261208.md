# Expiry R3c: "Use soon" and "Expired" in Alerts — local evidence

Recorded: 2026-12-08. Branch: `workstream-c/r3c-expiry-reminders`, based on
`main` at the merge of PR #124 (R3b). Step R3c of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r3--expiry-dates-and-reminders),
following [decision 0016](decisions/0016-expiry-dates.md). The owner approved
it on a local preview. Migration 0064. Local evidence only.

## What changed

- **What's left of a delivery** ([rules](../src/lib/expiry-reminders.ts)): on
  hand is counted as the newest deliveries' first, each up to what it added; a
  dated delivery is still on the shelf only for the part newer deliveries don't
  account for. Older stock (opening counts, deliveries from before the setting)
  takes the rest and has no date. A count that shows less stock therefore shrinks
  the oldest delivery first. Worked out each time; nothing is stored.
- **Reminders** ([reader](../src/lib/d1-expiry-reminders.ts)): **Use soon** from
  2 days before the use-by date, **Expired** from the date itself, for each dated
  delivery with something left. Only products with a dated delivery due in that
  window are read. Each reminder carries the amount left ("2 cases", "1.5 L"),
  the delivery day, and what the waste form fills in: the amount in the
  product's stock unit to 2 decimals and the stock version. No prices or costs.
- **Alerts** ([alerts reader](../src/lib/d1-stock-alerts.ts),
  [route](../src/app/api/inventory/alerts/route.ts)): reminders come with the
  existing alerts, managers and the owner only. The device sends its own day;
  the server uses it when it is within a day of its own (UTC) day, otherwise its
  own. The response also carries the server's clock, so waste recorded from a
  reminder is never dated in the future.
- **Home** ([card](../src/components/workspace/stock-alerts.tsx),
  [reminder](../src/components/workspace/expiry-reminder-item.tsx)): one list,
  in this order: Ran out, Expired, Urgent, Use soon, Running low. A reminder
  reads "Whole milk · Expired · 6 gallons · expired today · From the delivery on
  Dec 7". **Record waste** opens "Amount thrown out" with what's left filled in
  and editable, and "Reason: Spoiled / expired". The count beside Home includes
  the reminders. A save that can't be confirmed keeps the same entry and offers
  **Retry**.
- **Recording it** ([waste entry](../src/lib/d1-waste.ts),
  [clearing](../src/lib/d1-delivery-dates.ts),
  [contract](../src/lib/waste-contract.ts)): the normal waste entry, with the
  same permission and history, plus the delivery it clears. The delivery is then
  marked as cleared in the same batch, guarded by the same stock version, so
  both are saved or neither. A cleared delivery has nothing left, whatever the
  estimate said, so the reminder goes away even when a smaller amount was
  found. The server refuses a delivery without a date, one of another product,
  and one already cleared; a retry adds nothing; the same entry for a different
  delivery is refused.
- **Table** ([migration 0064](../drizzle/0064_delivery_clearances.sql),
  [schema](../src/db/schema.ts)): `inventory_delivery_clearances`, one row per
  cleared delivery: the waste entry, product, who and when. Triggers keep rows
  as recorded.
- **Wording**: "12 each" instead of "12 eaches" wherever a container is called
  "each" ([plural](../src/lib/unit-preferences.ts)).

The roadmap expected no schema for R3c. The clearance table was needed because
the waste amount is editable: without it, a delivery recorded with less than
the estimate would keep a reminder for the difference.

Not in this step: the Staff tablet list (R3d) and reminders by email (with
R2c).

## Tests

- [`tests/expiry-reminders.mjs`](../tests/expiry-reminders.mjs) (new):
  - What's left: newest first, older deliveries used up, stock beyond the
    deliveries, nothing on hand, an undated delivery, a cleared delivery, and
    two deliveries at the same time.
  - Reminder days (on the day, past, 1 and 2 days before, 3 days), the device's
    day versus the server's, the wording, and the amount in a unit (each, L,
    fl oz, a product's own measure).
  - On a database built from every migration, through the inventory and waste
    routes:
    - nothing due 3 days before; Use soon 2 days before; Expired on the day,
      expired before use soon;
    - reading changes nothing; another café sees none;
    - waste for another reason shrinks the oldest delivery;
    - recording it with the amount changed from 14 to 10 clears it, and the
      newer delivery keeps its own reminder;
    - a retry adds nothing; the same entry for another delivery is refused;
    - refused with nothing saved: already cleared, an undated delivery, another
      product's delivery, a stale stock version, more than is on hand, and an
      over-long reference;
    - a failed batch keeps no clearance; a stale version writes none;
    - a count down to 5 shrinks what's left to 5;
    - Staff can record it (waste keeps its permission); another café 403,
      signed out 401; rows can't be changed or deleted.
  - Alerts route: a delivery 7 days ago shows Expired for the device's day and
    Use soon for a device still on yesterday; no prices; the owner and managers
    200, Staff 403, another café 403, signed out 401.
- [`tests/stock-alerts.mjs`](../tests/stock-alerts.mjs): the empty view includes
  no reminders. [`tests/unit-preferences.mjs`](../tests/unit-preferences.mjs):
  "each" stays "each".
- Local preview walk-through (the example café, migration 0064 applied by
  Wrangler, three example deliveries saved through the delivery code): Alerts
  showed Croissants and Whole milk as Expired after "We ran out" and before
  Urgent, Half & half as Use soon, and 13 beside Home. **Record waste** on
  Croissants filled in 12; 0 was refused; 8 saved as "spoiled" with its
  delivery cleared; the reminder went away and the count went to 12. Checked
  on a desktop and a phone screen.

## Results

All run in this worktree on 2026-12-08 with the change staged and unchanged
during the run (the preview switches were on except where noted):

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (217 test suites) |
| `pnpm db:check` | passed (65 migrations match the schema and apply fresh) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed: Wrangler applied 0064 (5 statements); the table, its two indexes and both triggers are in the local database |
| `pnpm test:local` | passed with the main checkout's settings (its "PO drafts default off" step needs the preview switches off) |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

Lint adds nothing new: the changed files' only findings were already there
before this change (7 errors for plain page links in the workspace file, and
warnings in the workspace and Home panel).

## Rollback

Revert the code: Alerts no longer show reminders, and waste entries no longer
carry a delivery. Migration 0064 only adds a table; leave it in place. No
existing data is changed.

## Next

R3d: the Staff tablet's **Use first / Throw out** list, from the same reader.
