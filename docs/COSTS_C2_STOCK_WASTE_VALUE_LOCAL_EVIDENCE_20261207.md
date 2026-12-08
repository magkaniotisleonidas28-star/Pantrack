# Costs C2: stock value and waste cost — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/c2-stock-waste-value`, based on
`main` at the merge of PR #118 (C1). The second of the three costs steps the
owner chose on 2026-12-07. The owner asked what stock value is for (month-end
food cost, over-ordering, loss) and chose to keep it, small. The owner reviewed
it on a local preview and renamed Home's box from "Money" to "Stock & waste".
Local evidence only.

## What changed

- **Waste totals** ([read](../src/lib/d1-waste-totals.ts),
  [route](../src/app/api/inventory/waste-totals/route.ts)). A new read-only
  route gives the last 7 days' waste per product from the stock history:
  single-product and café-item waste are both kept there as negative amounts,
  and waste put back nets out. Family `waste-totals` needs `operate`, so only
  managers and the owner can read it. Amounts only; prices stay on products.
- **Pricing** ([calculation](../src/lib/stock-money.ts)): each amount is priced
  with its product's cost per unit from C1. Products without a cost are listed
  apart, never guessed, and empty stock is skipped.
- **Home** ([Home](../src/components/workspace/home-panel.tsx)): a **Stock &
  waste** box for managers and the owner with **Stock on hand** (what's on the
  shelf is worth at what was paid) and **Waste, last 7 days**, and, when some
  products have no cost, how many weren't counted, with a link to Stock.
- **Waste page** ([note](../src/components/workspace/waste-cost-note.tsx)):
  "Waste in the last 7 days: $…" under the heading, for managers and the owner.
- **Product panel**: "Worth $…" under on hand.
- No migration. Staff aren't sent prices, and the totals route refuses them.

## Tests

- [`tests/stock-money.mjs`](../tests/stock-money.mjs) (new): stock value of
  milk, beans and cups at the sample prices; unpriced and free products listed
  apart; empty stock skipped; dollars wording. On a database built from every
  migration: waste in the last 7 days only, not older waste, not other use, not
  another café's; priced 3 cartons at $6 = $18.00.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs): the new route is
  classified and checked at all three levels (Staff refused).
- [`pnpm access:check`](../scripts/cafe-access-check.mjs): after Whole milk is
  set up with 40 cartons, Home's Stock & waste box shows $240.00 (a $24 case of
  4 is $6 each) and $0.00 waste.
- A walk-through on the local preview with two example wastes (2 L of milk,
  250 g of beans): Home shows Stock on hand $163.89 and Waste $10.00; the Waste
  page shows $10.00; Whole milk's panel shows Worth $40.43; no page errors.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, all passing on the first full run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (213 test suites) |
| `pnpm db:check` | passed |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (no new migration) |
| `pnpm test:local` | passed |
| `pnpm a8:check:browser` | passed |
| `pnpm headers:check` | passed |
| `pnpm addresses:check` | passed |
| `pnpm products:check` | passed |
| `pnpm access:check` | passed |
| `pnpm switch:check` | passed |
| `pnpm sales:check` | passed |
