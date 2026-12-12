# Items list hides archived items — local evidence

Recorded: 2026-12-12. Branch: `workstream-c/hide-archived-items`. The owner
asked whether archived recipes could be hidden or deleted, then agreed the plan
in conversation. **No migration.** The owner approved the screen in a live local
preview on 2026-12-12. Local evidence only: no hosted site or data was touched,
and nothing was deployed.

## Why hide, not delete

Sales, waste and usage records point at the exact recipe version in use when
they happened, and the database refuses to delete a version that history still
points at. Deleting would break past usage and cost figures. Archiving already
keeps an item out of use; what was missing was a way to keep it out of sight.

## What changed

- **Hidden by default.** On **Recipes → Items**, an item whose shown version is
  archived (no active or draft version) is left out. The item count and pages
  count only items in use.
- **Show archived (N) / Hide archived.** A button beside Previous and Next shows
  the archived items after the items in use, still tagged "archived". It only
  appears when there are archived items.
- **Search covers both.** The number on the button counts archived items that
  match the search, so a search for an archived item shows "No matching items"
  and **Show archived (1)**.
- **All archived.** When every item is archived, the list says "No items in
  use" instead of "Your items start here".
- **Archiving from the screen** removes the item from the list straight away and
  raises the number on the button.

Files: [`recipe-list-items.ts`](../src/components/workspace/recipe-list-items.ts)
(new: which version stands for each item, the search, and the hiding) and
[`recipe-list.tsx`](../src/components/workspace/recipe-list.tsx) (the button and
empty state). Which version stands for an item is unchanged: active, else
draft, else newest. Existing button styles only; no new colours or layout.

**Permissions and data.** Display only. The screen already receives every
version for the café; no route, contract or permission changes. Option sets,
modifiers, legacy recipes and version history are unchanged.

**Compatibility and rollback.** Nothing stored changes. Rolling back shows
archived items in the list again.

## Verification

| Check | Result |
| --- | --- |
| `node tests/recipe-list-items.mjs` (new) | Passed |
| Deliberate breakages | 5 of 5 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (233 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed (see below) |

`pnpm test:local` first failed its "PO drafts default off" check, because this
worktree's ignored `.dev.vars` still had the preview switches on for the
owner's preview. With `.dev.vars` back to its defaults and the source
unchanged, it passed.

The test ([`tests/recipe-list-items.mjs`](../tests/recipe-list-items.mjs))
covers hidden by default, shown after the items in use with the newest version,
search on both (any letter case) with the count following it, an item with an
older archived version but a current one, and an empty list.

**Deliberate breakages, each caught, then restored:** archived items shown while
hidden; archived items mixed in by name; the count ignoring the search; an
active version not preferred; a letter-case-sensitive search.

**Browser check.** On this computer's local preview, as the local test user, in
a fictional café ("Archive preview café") with three made-up products and seven
items, three archived, all created through the local API. The Playwright MCP
browser can't start here (it is set to Google Chrome, which isn't installed), so
the check used `playwright-core` with its own Chromium. It confirmed, with no
page errors: 4 items and **Show archived (3)** by default; all 7 in order after
pressing it, and **Hide archived**; hiding again; a search for "winter" showing
"No matching items" and **Show archived (1)**, then the item; archiving
Americano removing it and showing **Show archived (4)**; and the list, page
row and button fitting a 390-pixel phone screen above the tab bar.
