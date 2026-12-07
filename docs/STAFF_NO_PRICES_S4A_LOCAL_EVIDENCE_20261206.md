# No prices for Staff (S4a) — local evidence

Recorded: 2026-12-06. Branch: `workstream-c/s4-staff`, based on `main` at
`d518329`. It is **local evidence only**: nothing was deployed. It is the first
part of step S4 of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md).
[Decision 0013](decisions/0013-cafe-account-and-pins.md) says Staff see "recipes
without prices", and the roadmap's S4 is done when "no prices are sent to
Staff, not only hidden". The owner chose on 2026-12-06 to do this before the
name list (S4b) and the tablet screens (S4c).

## What a Staff session could get, and what changed

Every route a Staff session may open was checked:

| Answer | Before | Now |
| --- | --- | --- |
| Catalog (`/api/workspace`) | each product's price and price status | left out for Staff |
| Reorder suggestions (`/api/replenishment/*`) | open at Staff; carry price estimates | Manager and above (new `replenishment` route family) |
| Delivery counts | blind for Staff already: names and packs, no amounts or prices | unchanged |
| Recipes (`/api/sales`) | Staff get recipes only, no imports or mappings | unchanged |
| Stock, levels, usage, waste, run-outs, members, café list, devices | no money fields | unchanged |

Orders and removed products were already left out for Staff. Purchasing,
supplier, spending, payment and Clover routes were already Manager or Owner.
No migration.

## Tests

[`tests/session-levels.mjs`](../tests/session-levels.mjs) gives the test café a
product priced $987.65 and, for every route and action a Staff session (and a
staff member's own account) may use, checks the answer contains neither that
number nor any `price`, `priceKnown`, `priceEstimate`, `unitPrice`, `…cost…`,
`total…` or `spend…` field; more than 40 answers are checked. The same catalog
at Manager level does carry the price, so the check is real. It also states
that reorder suggestions are closed to Staff.

To check the test itself, each change was undone once: sending the price to
Staff made it fail, and opening reorder suggestions to Staff made it fail.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 206 suites |
| `pnpm db:check` | Passed: 60 migrations; none new |
| `pnpm build` | Passed |
| `pnpm test:local` | Failed first: this new worktree's local database lacked 0057–0059. After `pnpm db:migrate:local` applied them, passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 27 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |
| `pnpm access:check` | Passed |

## Not covered

- Answers the test café has no data for (for example reorder suggestions,
  which are now closed to Staff anyway). The check sees what Staff can get
  from the test data.
- Costs pages that don't exist yet (stock value, waste cost, drink cost): they
  will be built for Manager and above.
- Hosted use.
