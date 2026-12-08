# Products and Stock as one page — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/products-stock`, based on `main` at
the merge of PR #115. Asked by the owner on 2026-12-07: Product catalog and
Stock "looked too similar and had overlapping functionality, and when setting
up stock these 2 pages felt disconnected". The owner reviewed it on a local
preview and asked for the supplier to be picked from the café's suppliers.
Local evidence only.

## Before

Both pages created products: Product catalog's **Add product** (supplier,
SKU, pack, price, category) and Stock's **Add stock** with "New item" (name,
optional supplier and SKU, "Add a price later in Product catalog"). Buying
details lived on one page and stock on the other.

## What changed

- **Stock is the product list** ([stock panel](../src/components/workspace/exact-inventory-panel.tsx)).
  Each row shows the name with supplier · pack · price in grey, its status,
  on hand, incoming and last count, and **Open**; tapping a row opens it too.
  The sample-products note (**Remove sample products** → **Remove all samples**
  or Keep) and **Removed products** with **Restore** moved here.
- **A product's panel** ([panel](../src/components/workspace/product-panel.tsx)):
  on hand with **Count**, **Receive** and **How it comes**, or **Set up stock**
  when it isn't set up; **Buying** (supplier, SKU, pack, estimated price,
  category, supplier link) with **Edit**; and **Remove product**, which asks
  first. Count, Receive and How it comes open the existing stock form on that
  action for that product only ([form](../src/components/workspace/stock-entry.tsx)).
- **Add product in two steps** ([workspace](../src/components/workspace/workspace.tsx)):
  step 1, "what it is and how you buy it", is the product form; **Next: how
  much you have** saves it and opens step 2, the stock form for it. Step 2
  starts from the pack typed in step 1 ([reading the pack](../src/components/workspace/stock-entry-model.ts)):
  "6 × 32 fl oz" is a carton of 32 fl oz, "5 lb bag" a bag of 5 lb, "1,000
  cups" a case of 1,000; anything it can't read falls back to guessing from the
  name, as before.
- **Supplier from a list** ([picker](../src/components/workspace/supplier-field.tsx)):
  the product form's supplier is chosen from the Suppliers page's list (the
  supplier registry where it's on, otherwise the owner's supplier list) plus
  suppliers the café's products already use, with "A new supplier…" for one
  not listed.
- **Products is no longer a separate page** with exact stock on: its address
  `/products` opens Stock and the menu has no Products item. Without exact
  stock (the older stock mode) the Products page and menu item stay.
- No server change except one message that pointed to Product catalog; no
  migration.

## Tests

- [`tests/product-pack-guess.mjs`](../tests/product-pack-guess.mjs) (new):
  every sample product's pack and others read into step 2's starting answers;
  unreadable packs fall back to the name guess.
- [`pnpm products:check`](../scripts/product-removal-check.mjs) moved to the
  combined page: a new café's 12 sample products on Stock; removing Whole milk
  from its panel with Keep first; gone after a refresh and from New order;
  restored from Removed products; all samples removed; phone width.
- [`tests/stock-status.mjs`](../tests/stock-status.mjs) checked the rows'
  old button names ("Update stock for …"); it now checks "Open …". The first
  full run caught this, and that the removal check found "Whole milk" in the
  hidden Removed products list while on New order; it now looks only at the
  order list.
- [`pnpm addresses:check`](../scripts/page-addresses-check.mjs): `/products`
  opens Stock; no separate Products menu item.
- [`tests/browser/stock-entry-app.mjs`](../tests/browser/stock-entry-app.mjs)
  (run by hand against a served app; not part of the regular checks) now adds
  products in two steps and opens How it comes and Receive from a product's
  panel; it passed against the local preview on 2026-12-07, including a
  delivery whose reply was lost being retried exactly once.
- A walk-through on the local preview: `/products` opens Stock; a product's
  panel; Count opens the stock form on a count; Add product step 1 with the
  supplier chosen from Borough Coffee Co., Northline Dairy and Service Supply;
  step 2 starting from "carton that holds 32"; no page errors.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, after the two test fixes above:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (211 test suites) |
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

## Not covered here

- Supplier, SKU, pack and order unit are still required in step 1, because
  ordering needs them; making some optional would be a separate change.
- The catalog's pack text and the stock setup's container stay two records;
  step 2 only starts from the first.
