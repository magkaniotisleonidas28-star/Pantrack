# Costs C1: ingredient cost per unit — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/c1-ingredient-cost`, based on
`main` at the merge of PR #117. The first of three costs steps the owner chose
on 2026-12-07: ingredient cost, then stock value and waste cost, then cost and
profit per menu item (selling price from Clover, or typed). Decision 0013:
managers and the owner see all costs; Staff see none. The owner approved it on a
local preview. Local evidence only.

## What changed

- **Cost per unit** ([calculation](../src/lib/ingredient-cost.ts)). A product's
  estimated price is per order unit; its pack says what that holds: "4 × 1
  gallon" is 4 gallons, "5 lb bag" 5 lb, "1,000 cups" 1,000 each. For a product
  stocked as items (cartons), "4 × 1 gallon" is 4 items. So Whole milk at $24 a
  case is $6.00 per gallon. Costs in mL or g show in the café's everyday units
  (per fl oz or oz in US cafés, per L or kg in metric ones). Money is an
  estimate, so ordinary numbers are used; stock amounts stay exact.
- **One question when the pack can't be read**
  ([line](../src/components/workspace/ingredient-cost-line.tsx)). The panel says
  "Pantrack can't tell from the pack" (or that the pack and the stock unit
  don't match) and asks "How much is in one case?", with an amount and a unit
  that fits how it's stocked. The answer is saved with the product as
  `contents` and wins over the pack; **Change** edits it.
- **Where it shows:** a **Cost** line under Buying in the product panel, for
  managers and the owner. Staff aren't sent prices (S4a), so they can't get a
  cost either.
- **Saved and checked by the server** ([route](../src/app/api/workspace/route.ts)):
  `contents` is optional, with a positive amount of up to six decimal places and
  a known unit; anything else is refused.
- **One pack reader:** the stock form's start-from-the-pack (PR #116) now uses
  the same reader, with the same results.
- No migration (products keep their details as JSON).

## Tests

- [`tests/ingredient-cost.mjs`](../tests/ingredient-cost.mjs) (new): the
  sample products' own prices and packs (milk $6.00 per gallon, or $6.00 each
  when stocked as cartons; beans $12.40 per lb; cups $0.074 each; syrup
  $0.315 per fl oz or $10.67 per L); no cost without a price or a readable
  pack; a pack that doesn't fit how it's stocked; the owner's answer wins and
  must fit; money wording.
- [`tests/product-removal.mjs`](../tests/product-removal.mjs): `contents` is
  saved with a product, and zero, negative, non-numbers, unknown units and
  extra fields are refused with nothing changed.
- [`tests/product-pack-guess.mjs`](../tests/product-pack-guess.mjs): unchanged
  results with the shared reader.
- A walk-through on the local preview: the four sample costs above; a product
  with pack "mixed case" says Pantrack can't tell, then "How much is in one
  case?" 4 L gives $9.00 per L with Change; no page errors.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, all passing on the first full run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (212 test suites) |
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
