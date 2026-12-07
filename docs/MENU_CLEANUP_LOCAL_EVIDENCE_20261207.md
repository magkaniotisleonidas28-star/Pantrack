# Side menu grouped by job — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/menu-cleanup`, based on `main` at
the merge of PR #114. Part of step 4 of the 2026-11-28 product review ("Clean
up Sales and the menu; hide unfinished pages"). The owner chose "Group by job"
on 2026-12-07. Local evidence only.

## What changed

- **Today:** Home, Inventory, Sales, Waste. **Inventory** now lists Stock,
  **Products** (was Product catalog, its own menu item under Buying), Recipes,
  **Usage** (was Usage & accuracy) and **Count history** (was Activity).
- **Buying:** New order (moved from Today), **What to buy** (was Inventory →
  Purchasing plan), Order history, Purchase-order drafts, Weekly drafts and
  Suppliers.
- **Nothing "coming soon" in the menu:** Sales → Insights and the three
  supplier tabs (Automation rules, Suggested orders, Schedule) are gone from the
  menu, so Suppliers has no tabs. **Payment methods** appears only once card
  setup works; until then it said "Coming soon".
- **Same addresses:** Products is still `/products` and What to buy is still
  `/inventory/purchasing-plan`, so bookmarks keep working; the menu lights up
  the item each page now sits under, and the browser title follows (for example
  "Inventory / Products").
- Page headings and a few sentences follow the new names (Products, What to
  buy, Usage, Count history).
- No server change and no migration ([menu](../src/components/workspace/workspace.tsx),
  [names](../src/components/workspace/workspace-navigation.ts)).

## Tests

- [`pnpm addresses:check`](../scripts/page-addresses-check.mjs): Products under
  Inventory opens `/products` titled "Inventory / Products"; What to buy opens
  the purchasing plan titled "What to buy" and isn't also under Inventory; the
  menu order puts New order, What to buy and Order history under Buying, after
  Inventory; Product catalog and Payment methods aren't menu items; Sales has
  no Insights tab and no "Soon" badge shows; every page still opens from its
  address with the new headings; back and forward still work.
- [`tests/workspace-address.mjs`](../tests/workspace-address.mjs) required
  every menu item to have its own address; it now knows What to buy opens
  Inventory's plan at `/inventory/purchasing-plan`. The first full run caught
  this.
- [`pnpm products:check`](../scripts/product-removal-check.mjs) and
  [`pnpm a8:check:browser`](../scripts/a8-browser/scenario.mjs) use the new
  names.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, after the address test fix above. The owner looked through the
menu on a local preview and said it looks good.

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (210 test suites) |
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

## Next

Combining Products and Stock into one page, with one short form for adding a
product (what it is, how you buy it, how much you have), as proposed to the
owner on 2026-12-07, with a preview first.
