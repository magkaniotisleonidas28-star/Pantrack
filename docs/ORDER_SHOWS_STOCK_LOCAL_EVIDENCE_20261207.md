# New order shows what's in stock — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/order-shows-stock`, based on `main`
at the merge of PR #116. Step 5 of the 2026-11-28 product review was "merge the
two ordering systems". On 2026-12-07 we found that only New order is switched on
for the development and pilot sites (Purchase-order drafts and Weekly drafts are
preview features that are off there). The owner chose to leave those off and fix
the one live gap the review found, "New order doesn't show what's in stock",
then move on to costs. The owner approved it on a local preview. Local evidence
only.

## What changed

- Under each product in New order that is set up for stock, a short line shows
  its status and how much is on the shelf, for example "● In stock · about 2
  bags on hand", using the same status rule as Stock and Home (green in stock,
  amber running low or count due, red out). Products not set up show nothing
  ([list](../src/components/workspace/order-product-list.tsx),
  [styles](../src/components/workspace/order-product-list.css)).
- It reads the stock the page already may read; no server change and no
  migration.

## Tests

- [`pnpm access:check`](../scripts/cafe-access-check.mjs): after Whole milk is
  set up with 40 on hand, New order shows "In stock · … on hand" for it and
  nothing for Oat milk, which isn't set up.
- A walk-through on the local preview: House espresso blend and Whole milk show
  "In stock · about 2 bags on hand" and "In stock · about 7¼ cartons on hand";
  no page errors.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, all passing on the first full run:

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
