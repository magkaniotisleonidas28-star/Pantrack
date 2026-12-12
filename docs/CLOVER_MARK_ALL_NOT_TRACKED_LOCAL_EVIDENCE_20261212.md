# Mark all other Clover items Not tracked — local evidence

Recorded: 2026-12-12. Branch: `workstream-b/clover-mark-all-not-tracked`. Builds
on [decision 0012](decisions/0012-clover-pilot-connection.md) (Not tracked) and
[decision 0018](decisions/0018-clover-pilot-sales-import.md) (pilot sales
import). Design: [spec](superpowers/specs/2026-12-12-clover-mark-all-not-tracked-design.md),
[plan](superpowers/plans/2026-12-12-clover-mark-all-not-tracked.md). **No
migration.** The owner approved the screen in a live local preview on
2026-12-12. Local evidence only, with a mocked Clover: nothing was deployed and
the pilot was not touched. The owner asked to release this together with the
Sales history change that follows.

## Why

On the pilot's first morning (read-only check, 2026-12-12), 39 Clover orders
came in and none came off stock: 37 were paused only by menu items the café
isn't testing, and the 2 with test drinks were paused by an unlinked option.
Marking each other item Not tracked one at a time was too slow.

## What changed

- **Mark all others Not tracked.** A button at the top of **Sort them out** and
  in the Clover screen's **Sales import** section. Pantrack reads the whole
  Clover menu itself, then asks, for example, "Mark 26 Clover items Not tracked?
  Your 4 linked items keep coming off stock." and marks every item that isn't
  linked to a recipe.
- **Items only.** Options are never marked in bulk, so a milk choice on a test
  drink is never ignored by accident. The hint under the button says so.
- **Safe and recorded.** Linked items and items already marked are skipped. Each
  new mark is logged once with who and when and can still be undone on its own.
  Pressing again marks nothing. Items added to Clover later still pause.
- **Afterwards,** paused sales waiting only on those items show as ready to try
  again (the existing note and **Review**).
- **Who:** owners and managers, as for a single Not tracked mark. Staff, other
  cafés and signed-out users are refused.
- **Limits:** up to 10 menu pages of 100. A longer menu, or any failed Clover
  page, marks nothing and says why.

Files: [`clover-menu-items.ts`](../src/lib/clover-menu-items.ts) (new: reads the
menu), [`d1-clover-not-tracked.ts`](../src/lib/d1-clover-not-tracked.ts)
(`markItems`: two statements however long the menu, using `json_each`, so it
stays inside D1's per-request query limit), the Not tracked route
([`route.ts`](../src/app/api/clover/not-tracked/route.ts): `countUnlinkedItems`
and `markUnlinkedItems`), and the button
([`clover-sales-status.tsx`](../src/components/workspace/clover-sales-status.tsx),
[`clover-connection.tsx`](../src/components/workspace/clover-connection.tsx)).
Existing colours and button styles; one small spacing rule.

**Compatibility and rollback.** The marks use the existing Not tracked tables
and log. Rolling back removes the button; marks already made stay, and each can
be undone in the **Not tracked** list.

## Verification

| Check | Result |
| --- | --- |
| `node tests/clover-mark-all-not-tracked.mjs` (new) | Passed |
| `node tests/clover-not-tracked.mjs` (existing) | Passed |
| Deliberate breakages | 7 of 7 caught (see below) |
| Browser check (Playwright, local preview, mocked Clover) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (234 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |

The new test uses an in-memory database with every migration and a mocked
Clover menu of 205 items over three pages (one linked, one already marked, one
hidden, one deleted). It checks: signed out 401, Staff 403, another café 403;
the count (201 to mark, 1 linked, 1 already marked) changes nothing; a Clover
failure on page 2 marks nothing and says why; marking marks 201 items, never the
linked, hidden or deleted ones, never an option, keeps the earlier mark as it
was, logs each new mark once with its own id, and uses at most 20 database
statements; a second press marks nothing and logs nothing; both paused sales
become ready to try again with nothing taken off stock yet; an owner can do it
too; a café without Clover is told to connect.

**Deliberate breakages, each caught, then restored:** linked items marked;
earlier marks logged again; new marks not logged; a partial menu used when
Clover fails; only 2 menu pages read; already-marked items counted as to mark; a
café without Clover reaching the menu read.

**Browser check.** On this computer, in a separate preview copy whose Clover
was a made-up stand-in (never committed; it never contacted Clover), with a
fictional café: 4 linked drinks, 30 menu items, 10 orders (9 paused, 1 taken off
stock). The Playwright MCP browser can't start here (it is set to Google
Chrome), so the check used `playwright-core` with its own Chromium. It
confirmed, with no page errors: the button at the top of **Sort them out**; the
question "Mark 26 Clover items Not tracked? Your 4 linked items keep coming off
stock."; afterwards "Marked 26 items Not tracked.", only the Oat Milk option
left, and "8 paused sales are ready to try again"; and the button in the Clover
screen's Sales import section answering "Every other item is already Not
tracked."
