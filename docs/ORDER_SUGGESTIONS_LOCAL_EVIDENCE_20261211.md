# What to buy on New order — local evidence

Recorded: 2026-12-11. Branch: `workstream-c/order-suggestions`. Step 4, the
last of the four fixes the owner asked for after using the site (2026-12-10),
after [step 3](ADD_PRODUCT_STEP1_LOCAL_EVIDENCE_20261211.md). **No migration
and no server change.** The owner approved the screen in a live local preview
on 2026-12-11. Local evidence only: no hosted site or data was touched, and
nothing was deployed.

## What changed

- **Suggested, on New order.** Above the supplier lists, every orderable
  product (supplier, code and price set) that is **Out** or **Running low**
  is listed. Each row shows what's on hand, a suggested amount ("24 bottles")
  and **Add**. **Add all** adds every suggestion still short. Adding sets each
  product to at least the suggested amount, never lowering an amount already
  chosen, and leaves everything else alone. Amounts can still be changed in
  the lists below.
- **The amount.** With exact stock, "Out" and "Running low" are the same rule
  as Stock, Home and the order rows (under 30% of the saved level). The
  amount refills the product to its saved level, less stock already on the
  way, in whole order units, up to 999. A product that is out with no saved
  level gets one, or nothing if some is on the way. Without exact stock, the
  older purchasing plan's own amounts are used, unchanged. Rule:
  [`order-suggestions-model.ts`](../src/components/workspace/order-suggestions-model.ts).
- **What to buy leaves the menu** (exact stock, the hosted setting). Its old
  address and bookmarks open New order, replacing the old address so Back
  doesn't return to it. The older stock mode keeps What to buy, where its
  targets are set.
- **Clover review**, the managers' review tool that sat on What to buy, is at
  the foot of New order for owners and managers. The exact stock page's
  purchasing-plan section and its unused inputs are removed.
- **Managers and owners only:** New order is not on the Staff screen, and the
  Clover review's server refusal for Staff is unchanged (the A8 check proves
  it).

Files: `order-product-list.tsx`/`.css` (the Suggested section, existing
buttons and row styles), `workspace.tsx` (menu, old address, Clover review,
setting several amounts at once), `exact-inventory-panel.tsx` and
`inventory-panel.tsx` (old plan section removed). The repeatable browser
checks `scripts/a8-browser/scenario.mjs` (Clover review from New order) and
`scripts/page-addresses-check.mjs` (menu, old address, Back) follow the move.

**Compatibility and rollback.** Nothing is stored differently. Rolling back
restores the What to buy page and menu item.

## Verification

| Check | Result |
| --- | --- |
| `node tests/order-suggestions.mjs` (new) | Passed |
| `workspace-address`, `order-product-groups` | Passed |
| Deliberate breakages | 11 of 11 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (228 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm addresses:check` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed (see note) |

**How the checks ran.** The full checks ran in order on the final source
(staged, unchanged). In that run every step passed up to the A8 browser check,
which stalled because the computer's display slept (a known local issue: the
test browser stops drawing). The A8 check then passed on the same source with
the display kept awake. Earlier runs found and fixed two real problems: a
screen-rule finding (the old What to buy address now moves to New order while
rendering, not in an effect) and the address check assuming a visit to What to
buy (it now opens Stock itself). Later repeat runs hit two timing-sensitive
tests outside this change, `document-archive-api` and
`po-cart-worker-processes`. Each also failed when run alone, and the archive
test also failed on the previous step's code without this change; GitHub's
checks passed on main.

**Deliberate breakages, each caught, then restored:** in-stock products
suggested; stock on the way ignored; amounts rounded down; no 999 limit; an
out product with a delivery coming still suggested; a product that can't be
ordered suggested; Add lowering a bigger amount; the order changed in place;
suggestions unsorted; the older plan's amount changed; wrong plurals.

**Browser check.** On this computer's local preview, as the owner of the
fictional preview café. The Playwright MCP browser can't start here (it is set
to Google Chrome, which isn't installed), so the check used `playwright-core`
with its own Chromium at laptop (1280 px) and phone (390 px) sizes:
- Levels were accepted for five products through the app, as a manager would.
- The old What to buy address opened New order ("New order | Pantrack"); the
  menu had no What to buy; Back didn't return to the old address.
- Suggested listed Decaf beans (21 bags), Caramel syrup (24 bottles) and Chai
  concentrate (41 cartons), each Running low with its stock on hand.
- One Add put one product in the order ("Add all (2)" left), and Add all put
  the rest in ("All added", 3 products across 2 suppliers).
- Clover review was at the foot of the page.
- No sideways scrolling and no page errors.
