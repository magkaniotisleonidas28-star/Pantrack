# Removing products — local evidence

Recorded: 2026-12-02. Branch: `workstream-c/remove-products`, based on `main`
at `6845156`. It is **local evidence only**: nothing was deployed. It is the
last small fix from the owner's product review of 2026-11-28
([list](CAFE_ACCOUNT_ROADMAP.md)).

## The finding

Product catalog could add and edit products but not remove one. Every new café
also starts with 12 sample products that could never be cleared.

## What changed

- **Removing hides, never erases** ([code](../src/lib/product-removal.ts)).
  Stock history, waste, orders, supplier drafts and sales corrections all point
  at products, and the database refuses to delete one they use. A removed
  product keeps its row, with `removedAt` and `removedBy` added to its details.
  No migration.
- **A product a current recipe uses stays.** That covers a recipe's
  ingredients, its add-ons, an option set's choices and an unsaved recipe
  draft. Pantrack names the recipes. Archived recipes are history and don't
  count. Removal and recipe saving check each other inside the same database
  write, so one landing just before the other can't slip through.
- **Hidden from:** New order, stock and the setup guide, waste, "We ran out",
  "How much is really used", supplier and purchase-order lists, reorder
  suggestions, Home's counts, and the staff screen. A removed product can't be
  ordered, edited, or added to a recipe or option set.
- **Still allowed:** receiving a delivery already on its way, and every past
  record.
- **Product catalog** ([screen](../src/components/workspace/product-catalog.tsx)):
  a Remove button on each product with a confirmation, a "Remove sample
  products" button while samples are listed, and a Removed products list with
  Restore. Owners and managers only; the server refuses staff.
- Removing a product also takes it out of the unfinished order on New order.

The [workspace API](../src/app/api/workspace/route.ts) gains `removeProduct`,
`restoreProduct` and `removeSamples`, and returns removed products in a
separate `removedProducts` list (empty for staff). Going back is reverting the
change. Products removed meanwhile would then show again, which is harmless.

## Tests

[`tests/product-removal.mjs`](../tests/product-removal.mjs), on a database
built from every migration:
- removing and restoring; another café's product is untouched;
- a recipe ingredient, an add-on and an option set each keep a product, with
  the recipe named; archiving the recipe or set frees it;
- a removed product can't enter a recipe or an option set, and a removal that
  lands while a recipe is being saved stops that save;
- run-out and waste lists skip removed products;
- sample products: the 11 nothing uses are removed and the one a recipe uses is
  named;
- the route: signed out, staff, another café, a stale edit, ordering a removed
  product, restoring, then editing and ordering again.

[`pnpm products:check`](../scripts/product-removal-check.mjs) uses the
**built** site in Chrome: remove one product (and "Keep" first), refresh, New
order doesn't offer it, restore it, remove all 12 samples, and the phone layout
with no sideways scrolling.

Two mistakes were found and fixed before this was finished. Archiving a recipe
leaves its add-ons marked current, so an archived recipe still blocked removal.
On a phone, some Restore buttons wrapped under the name.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 200 suites |
| `pnpm db:check` | Passed; no new migration |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |

## Not covered

- An open "We ran out" report for a product removed afterwards still shows, by
  its code rather than its name, until someone resolves it.
- Safari and Firefox. Hosted use.
