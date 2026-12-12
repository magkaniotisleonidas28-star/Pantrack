# Clearer Sales history — local evidence

Recorded: 2026-12-12. Branch: `workstream-b/sales-history-details`. Builds on
[decision 0012](decisions/0012-clover-pilot-connection.md) and
[decision 0018](decisions/0018-clover-pilot-sales-import.md). Design:
[spec](superpowers/specs/2026-12-12-sales-history-details-design.md),
[plan](superpowers/plans/2026-12-12-sales-history-details.md). **No
migration.** The owner chose "items and the amounts taken" and approved the
screens in a live local preview on 2026-12-12. Local evidence only, with a
mocked Clover: nothing was deployed and the pilot was not touched. The owner
asked to release this together with
[Mark all others Not tracked](CLOVER_MARK_ALL_NOT_TRACKED_LOCAL_EVIDENCE_20261212.md) (pull request #151).

## Why

On the pilot's first morning the owner couldn't tell what each sale was ("Clover
order 2PMA5WM8KTGBM"), how many sales came in, or whether anything came off
stock. Replaced copies ("Replaced by a newer version from Clover") looked like
duplicates, and **Show all** under Recent sales sometimes did nothing.

## What changed

- **Today's counts** on Sales history: "Today: 10 sales · 4 taken off stock · 5
  Not tracked only · 1 paused". Each order counts once and replaced copies are
  ignored. "Not tracked only" appears only when there are some: those orders
  took nothing.
- **Sales named by what was in them** ("Iced Pistachio Latte Small, Bottled
  Water", up to three then "+N more"), with the time and order code underneath,
  on Sales history, Recent sales and Needs your attention. "Changed in Clover"
  is gone.
- **Details** under each sale: every item and option with **Taken off stock**,
  **Linked · not taken yet**, **Not tracked** or **Waiting for a link**, and for
  a sale that came off stock, what it took in the café's units.
- **Replaced copies are no longer listed.** They never took stock.
- **Show more** loads 50 older sales at a time; **Show all** under Recent sales
  only appears when it adds sales.
- **Names** come from what Pantrack already holds: the recipe version used (or
  the recipe's current name), recipe option names, and the Clover name saved
  with a Not tracked mark. Anything else shows "Clover item CODE" or "Option
  CODE". Clover is not asked on page load.
- **Who:** owners and managers. Staff keep the short list (time and result).

Files: [`d1-sales-history.ts`](../src/lib/d1-sales-history.ts) (new: a page of
sales, their details and today's counts; link status follows sales processing;
a fixed number of lookups per page plus one option-link check per distinct
linked option on sales not yet taken), the sales events route
([`route.ts`](../src/app/api/sales/events/route.ts): `view=history` and
`details`), [`sale-details.tsx`](../src/components/workspace/sale-details.tsx)
(new), [`sales-exceptions.tsx`](../src/components/workspace/sales-exceptions.tsx),
[`sales-panel.tsx`](../src/components/workspace/sales-panel.tsx) and
[`sales-review.css`](../src/components/workspace/sales-review.css) (existing
colours; spacing for the details). The Sales page check
([`sales-page-check.mjs`](../scripts/sales-page-check.mjs)) now covers names,
details, hidden replaced copies, today's counts and Show more.

**Compatibility and rollback.** Read-only: nothing about how sales come off
stock changed, and existing responses only gained fields. Rolling back restores
the old rows.

**Found in the preview, unchanged here:** sales paused before items are marked
Not tracked don't restart on the next import; each needs **Try again**. The
owner chose not to add a "Try all again" button.

## Verification

| Check | Result |
| --- | --- |
| `node tests/sales-history-details.mjs` (new) | Passed |
| `node tests/m2-security.mjs`, `node tests/sales-recovery-runtime.mjs` | Passed |
| Deliberate breakages | 6 of 6 caught (see below) |
| `pnpm sales:check` (built site, Playwright) | Passed |
| Browser check (Playwright, local preview, mocked Clover) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (234 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (fresh local database) |
| `pnpm test:local` | passed |

The new test uses an in-memory database with every migration and a mocked
Clover. It checks names, statuses and amounts for: a latte taken off stock; a
latte with a Not tracked gift card; a paused order with an unlinked option and a
Not tracked item, sent twice (listed and counted once); an unknown item; an order
Pantrack couldn't read; a gift-card-only order; a sale entered by hand. Also:
today's counts; paging with no sale repeated or skipped; another café sees
nothing; an item linked after its sale came off stock still shows Not tracked; a
sale changed in Clover after coming off stock counts once, as taken; a product
without a name shows "A product"; and the route (signed out 401, Staff 403 with
their short list unchanged, another café 403, managers 200, page size bounded,
details for every listed sale).

**Deliberate breakages, each caught, then restored:** paging repeating a sale;
replaced copies listed; an untaken line of an applied sale shown as linked;
paused counted for orders already taken; Not tracked only orders counted as
taken; Staff reaching the details.

**Browser check.** On this computer, in a separate preview copy whose Clover was
a made-up stand-in (never committed; it never contacted Clover), with a
fictional café of 4 linked drinks, 30 menu items and 10 orders, after **Mark all
others Not tracked** and **Try again**: "Today: 10 sales · 4 taken off stock · 5
Not tracked only · 1 paused"; each sale named by its items; Details for "Iced
Pistachio Latte Small, Bottled Water" showing Taken off stock / Not tracked and
"Espresso beans 0.63 oz · 12 oz cups 1 each · Whole milk 8.12 fl oz · Pistachio
syrup 1.01 fl oz"; the paused "Iced Pistachio Latte Medium" showing Linked · not
taken yet and "Option OATMLK · Waiting for a link"; no Show all with ten sales;
no page errors.
