# Staff counting from Stock (S5a) — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/s5-staff-counts`, based on `main` at
`fb1b68d`. The first part of step S5 of the
[café account roadmap](CAFE_ACCOUNT_ROADMAP.md): "Counting without approval.
Staff counts, 'Are you sure?', flags on Home, and undo". The owner asked on
2026-12-07 for counting to live on the existing Stock button rather than a new
tile. S5 is in two parts: S5a (this) lets Staff count; S5b adds the flag on the
manager's Home and undo. Local evidence only.

## What changed

- **Staff may count stock, and only count**
  ([gate](../src/lib/authorization.ts), [route](../src/app/api/inventory/route.ts)).
  A new `countStock` permission is given to every level. The shared gate lets
  Staff through only for a count (`countExact`, or `packageStockExact` with
  `movement: 'count'`), and the inventory route checks the same again; receiving,
  other movements and setup are still refused.
- **"Are you sure?" for far-off counts**
  ([count logic](../src/lib/d1-inventory-management.ts),
  [packs](../src/lib/d1-stock-pack.ts)). Decision 0013 calls a count far off
  when it is more than 25% and more than one everyday unit (such as a bag or a
  carton) from what Pantrack expects. For things counted one by one the unit is
  one item (a carton); for weights and volumes it is one bought pack (a bag).
  A far-off Staff count is refused with code `far_off` and a plain message, and
  nothing is saved; sent again with `confirmFarOff: true`, it saves. Managers and
  the owner are never asked. The check runs inside the shared count logic, so
  counting in packs plus loose units is checked the same way.
- **The name goes with each count.** Counts are recorded in the entry list
  ([`staff-names.ts`](../src/lib/staff-names.ts)) as kind `count`, with the
  device, the level and the tapped name or Skip. The `count` kind already
  existed in migration 0060; no migration.
- **The Stock screen**
  ([screen](../src/components/workspace/employee-workspace.tsx),
  [count form](../src/components/workspace/staff-stock-count.tsx),
  [styles](../src/components/workspace/staff-home.css)). Each product set up for
  exact stock has a Count button. The first Count asks "Who's this?" (names and
  Skip) once; the name is kept for every count until leaving Stock. A product
  bought in packs is counted as "Full case (holds 12 each)" plus "Loose each";
  others as one amount. A far-off count shows "Are you sure?" with what Pantrack
  expected, "Count again" and "Save anyway". After saving, the row shows the new
  amount and "Whole milk saved." If stock changed while counting (a sale, say),
  the save is refused, the list reloads, the typed numbers stay, and saving
  again uses the new stock. Staff still see no prices.
- **A sale at the same moment is counted once.** Unchanged and already tested:
  a sale timed at or before the latest count is held for review
  (`before_count_cutoff`), never taken off the new count
  ([`inventory-consumption-d1.mjs`](../tests/inventory-consumption-d1.mjs)).

## Tests

- [`tests/staff-counts.mjs`](../tests/staff-counts.mjs) (new), on a database
  built from every migration: close counts save; a count more than 25% and more
  than one carton off is refused with nothing saved, then saves when confirmed;
  more than 25% but one carton or less than one bag is not asked; more than a
  bag and 25% is; packs plus loose units are checked the same way; managers are
  never asked. Through the route: Staff count, get `far_off` (409), confirm,
  and a repeated confirmed count is the same count; the entry records `count`,
  Staff, the device and Skip; Staff pack counts work; Staff receiving (by pack
  or amount) is refused (403); a manager's far-off count saves.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs): `countStock` is
  allowed at every level; the inventory family's count actions are checked at
  all three levels.
- [`tests/inventory-count-receipts.mjs`](../tests/inventory-count-receipts.mjs)
  expected the old rule, Staff refused a count (403). It now checks that Staff
  receiving is refused and that a Staff resend of a saved count is the same
  count, with stock and history unchanged. The first full run caught this.
- [`tests/m2-security.mjs`](../tests/m2-security.mjs) sent Staff an empty
  `countExact` and expected 403; Staff may now count, so it gets the input
  check (400). Its empty `packageStockExact` (no `count`) is still refused
  (403) at the gate, which the second full run led to: the gate now looks at
  the movement too. [`tests/staff-counts.mjs`](../tests/staff-counts.mjs)
  checks the gate directly for counts, receiving, incoming, setup and others.
- [`pnpm access:check`](../scripts/cafe-access-check.mjs) on the built site: the
  owner sets Whole milk up (cartons, cases of 12, 40 on hand); on the tablet at
  Staff level, Count asks "Who's this?", Maria is tapped, 1 case and 0 loose is
  "Are you sure?" with "expected about 40 each, and this count says 12", Save
  anyway saves 12; the next Count isn't asked for a name and 1 case and 2 loose
  saves 14 once a "Stock changed" refusal (made by the check) has reloaded the
  list with the numbers kept; all four requests carried Maria; the database holds
  two `count` entries at Staff with a name; no sideways scrolling.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (208 test suites) |
| `pnpm db:check` | passed |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (no new migration) |
| `pnpm test:local` | passed |
| `pnpm a8:check:browser` | passed on rerun; the full run's attempt stopped on "database is locked" in the check's own database helper while the local server was writing, and passed in both earlier full runs |
| `pnpm headers:check` | passed |
| `pnpm addresses:check` | passed |
| `pnpm products:check` | passed |
| `pnpm access:check` | passed |

Earlier full runs found the two older tests described above; both were updated
and the full set run again.

## Not covered here

- The flag on the manager's Home and undoing a count: S5b.
- Products not yet set up for exact stock show their amount but no Count
  button; a manager sets them up first.
- The 25% and one-unit margins are to be tuned in the pilot (decision 0013).

## Rollback

Code only, no migration: revert the merge. Counts already saved by Staff stay
as ordinary counts in the history.
