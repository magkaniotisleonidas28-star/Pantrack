# Expiry R3d: "Use first / Throw out" on the Staff tablet — local evidence

Recorded: 2026-12-08. Branch: `workstream-c/r3d-tablet-expiry`, based on `main`
at the merge of PR #125 (R3c). Step R3d of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r3--expiry-dates-and-reminders),
following [decision 0016](decisions/0016-expiry-dates.md). The owner approved it
on a local preview. No migration. Local evidence only.

## What changed

- **List for every level** ([route](../src/app/api/inventory/expiry/route.ts),
  [permission](../src/lib/authorization.ts)): `GET /api/inventory/expiry`, family
  `expiry-reminders`, readable at Staff, Manager and Owner level, as the decision
  says ("every level reads the reminders"). The same reader as Home's Alerts
  (R3c), for the device's own day, with the server's clock for the waste time.
  No prices or costs. Reads only.
- **Tablet** ([list](../src/components/workspace/staff-expiry.tsx),
  [staff screen](../src/components/workspace/employee-workspace.tsx),
  [styles](../src/components/workspace/staff-home.css)): a **Use first / Throw
  out** box above the tiles, only when something is due. Expired deliveries are
  marked **Expired** with a **Throw out** button; those within 2 days are marked
  **Use first**. The 4 most pressing show, then "Show all". **Throw out** opens
  in the space under the tiles like the other tasks: "Who's this?" when staff
  names are on, then the amount left, filled in and editable, with "Reason:
  Spoiled / expired". Saving shows "Oat milk recorded as waste." and the item
  leaves the list. If someone else already recorded it, the task says so.
- **One waste form** ([form](../src/components/workspace/expiry-waste-form.tsx),
  [Alerts row](../src/components/workspace/expiry-reminder-item.tsx)): Home's
  Alerts and the tablet now share it (tablet-sized on the tablet). It is the
  normal waste entry with the delivery it clears, so Staff use their existing
  waste permission and a tapped name goes with the entry as with any waste.

## Tests

- [`tests/expiry-reminders.mjs`](../tests/expiry-reminders.mjs): the new list at
  Staff, Manager and Owner level returns the same reminders as Alerts, for the
  device's own day, with no prices or costs; Staff throw a delivery out through
  the waste route and it leaves the list, with only that delivery's stock gone;
  another café 403, signed out 401.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs): the new route is
  classified; every level is checked, and no answer Staff can get has a price.
- Local preview walk-through (the example café, with the test user set to Staff
  for the preview and back to owner afterwards; two example deliveries added
  through the delivery code): the list showed Almond milk and Oat milk Expired
  and Half & half Use first above the tiles. **Throw out** on Oat milk filled in
  4; 3 saved as "spoiled", "Oat milk recorded as waste." showed and it left the
  list. Checked at tablet and phone sizes, in light and dark.

## Results

All run in this worktree on 2026-12-08 with the change staged (the preview
switches were on except where noted):

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (217 test suites); see the note below |
| `pnpm db:check` | passed (65 migrations; none added) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed with the main checkout's settings (its "PO drafts default off" step needs the preview switches off) |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

Note on `pnpm test`: during the first run a temporary copy of a source file was
briefly made in the worktree for a lint comparison, so the run was repeated
with the source unchanged. Two repeats stopped in purchase-order document
archive tests (`document-archive-api`, then `document-archive-d1-runtime`)
when the local storage simulator dropped a connection ("fetch failed"); those
two tests then passed 4 of 4 times on this branch and 4 of 4 on `main`, and a
third full run passed all 217 suites. Recorded as intermittent, not caused by
this change.

Lint adds nothing new: the changed files' only finding was already there (the
plain sign-out link on the staff screen).

## Rollback

Revert the code: the tablet no longer shows the list and the route goes away.
Nothing stored changes.

## Next

R3 is complete. Next: R4 supplier invoices, which needs its own decisions with
the owner first.
