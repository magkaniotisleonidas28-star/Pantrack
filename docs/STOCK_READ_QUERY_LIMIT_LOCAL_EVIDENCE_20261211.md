# Stock loading and option saves within D1's query limit — local evidence, 2026-12-11

## Problem the owner reported

On the hosted site, saving after changing an option showed errors, the site
felt slow, and the browser console showed repeated `503` replies from the
stock address (`/api/inventory`). Cloudflare showed about 1.46k requests and
20 errors, which is light traffic.

## Cause (found locally)

Cloudflare D1 allows **1,000 queries per Worker request** on Workers Paid
(50 on Free); a `batch()` counts once. Going over throws, and the stock route
turns any unexpected error into `503 Could not load/save inventory`.

- Loading stock (`D1InventoryManagementService.read`) ran **one query per recipe
  version and one per option version**, old versions included.
- Saving a shared option set republished **every item using it in the same
  request**, each item running a full stock read plus about 50 publishing
  queries.
- Every option save adds new versions to every item using it, so the load
  cost grew with each edit.

Measured on a local copy with 20 drinks, each with a 4-choice milk set and a
4-choice syrup set (temporary local query counter, removed before commit):

| Request | Before | After |
| --- | --- | --- |
| Load stock (`GET /api/inventory`) | 578 queries | 20 |
| Update one item (`applyOptionSetsExact`) | 633 | 75 |
| Save a milk change used by 20 items | 14,498 (over the limit) | 312, then 75 per remaining item in its own request |

The hosted database was not read or changed; this is local evidence only.

## Change

- `src/lib/d1-inventory-management.ts`: the stock read loads all recipe
  ingredients and all option amounts in **one query each** and groups them in
  memory; choice groups and "more of the picked choice" extras are looked up
  by key instead of scanning lists. Same view, same order.
- `src/lib/d1-recipe-option-sets.ts` and `recipe-option-sets-contract.ts`:
  saving or removing a set updates at most `OPTION_ITEMS_PER_REQUEST` (4)
  items itself and returns the rest as `pending`.
- `src/components/workspace/recipe-option-sets.tsx`: after a save or removal,
  the screen updates each pending item in its own request (the existing
  **Update now** action) and shows the same messages as before. If the screen
  closes midway, the set still shows "items to update" with **Update now**.
- No migration, no new screen text, no look change.

## Checks

- New `tests/option-set-query-limit.mjs`: a D1 stand-in that refuses more than
  1,000 queries per request. With 20 items and 3 milk edits plus a removal it
  checks: the stock read stays at 13 queries however much history grows; each
  save stays under 1,000; each single-item update stays under 300; every item
  ends with the latest milk; old and new versions keep their own amounts; a
  removed set leaves no item.
- **Deliberate breakages, each caught, then restored:**
  - Old stock read with the new save loop: `stock read used 211 queries`.
  - Old save loop with the new stock read: `Too many API requests by single
    Worker invocation`.
- The 35 existing test suites that use the stock or option-set code passed.
- Browser check (Playwright, `playwright-core` with its own Chromium, local
  site, 20 drinks): editing a milk quantity on **Option sets** showed "Option
  set saved. 20 items updated." in 0.9 s, using 1 save and 16 single-item
  updates, with no server errors or page errors; afterwards no set showed
  items to update.

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (228 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm addresses:check` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed (see note) |

The checks ran in order on the staged, unchanged source. In that run every
step passed up to `pnpm a8:check:browser`, whose own setup timed out (its
database tool did not exit within three minutes after applying every
migration, before the browser opened). The A8 check then passed alone on the
same source.

## Not covered

- The hosted site keeps failing until this is released; releasing is a
  separate, owner-approved step.
- On Workers **Free** (50 queries per request) a single item update (about 75
  queries) would still be refused; the hosted plan was not checked.
- The `404` replies in the same console (purchase orders, suppliers, invoices,
  spending limits, weekly drafts) are features switched off on the hosted
  site; they are expected and unrelated.
