# Staff tablet screens (S4c) — evidence

Recorded: 2026-12-07. Branch: `workstream-c/s4c-tablet`, based on `main` at
`550be50`. The last part of step S4 of the
[café account roadmap](CAFE_ACCOUNT_ROADMAP.md): "Staff screens, for a tablet
first: Waste, Ran out, Count, Deliveries, Recipes; tap your name". The owner
chose on 2026-12-06 to ask for the name as each task starts, with Skip.
Counting stock by Staff is step S5. Local results are below; the development
site release for the owner's preview is recorded separately.

## What changed

- **The staff screen** ([screen](../src/components/workspace/employee-workspace.tsx),
  [styles](../src/components/workspace/staff-home.css)) is rebuilt around big
  tiles: Record waste, We ran out, Count a delivery (only while deliveries are
  served), Recipes and Stock. Two or three across on a tablet, one per row on a
  phone. The café's name, the level with Unlock, and the light/dark switch sit
  at the top; a café device no longer shows the café selector above it.
- **"Who's this?"**: when names are on and listed, Record waste, We ran out and
  Count a delivery start with big name buttons and Skip. The choice is held
  only for that task ([`staff-task.ts`](../src/lib/staff-task.ts)) and sent
  with its saves as `X-Pantrack-Staff-Name`, which the server records (S4b).
  The task ends when its sheet or dialog closes or another screen opens, so the
  next person is asked again.
- **Recipes and Stock**: search, large rows, ingredients with amounts, stock on
  hand or "Not counted yet". No prices: Staff aren't sent any (S4a).
- The waste sheet reports when it closes, and "We ran out" can be opened from a
  tile; both still work as before elsewhere.

## Tests

[`pnpm access:check`](../scripts/cafe-access-check.mjs) on the built site:
the tablet's staff home with no sideways scrolling; We ran out asks "Who's
this?", the tapped name goes with the report, Skip sends `skip` and the next
task asks again; Stock with search and no dollar amounts on the screen;
Recipes; the phone's staff home with no sideways scrolling.

[`pnpm a8:check:browser`](../scripts/a8-browser/scenario.mjs) waited for the old
staff screen's heading; it now waits for the new one and still checks that the
review sections are absent. The first full run caught this.

## Verification (local)

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 207 suites |
| `pnpm db:check` | Passed: 61 migrations; none new |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 28 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |
| `pnpm access:check` | Passed |

## Fix after the owner's first look (2026-12-07)

The owner reported "the staff screen is black". On a device in dark mode the new
screen took the device's own dark colours: Pantrack light defined no card
colours for it, so the tiles were near-black with dark text; the old staff
screen's colour rules applied only to its container name. The screen now uses
that name too and defines its light card colours, and in Pantrack dark its
outline buttons are dark green with light text. `pnpm access:check` now opens
the staff screen on a dark-mode device and checks the page, tile, text and
Unlock button colours in Pantrack light and Pantrack dark.

## Changes from the owner's review (2026-12-07)

The owner said the screens looked good and asked for two changes:
- **Tasks open in the space under the tiles** instead of a pop-up or a side
  sheet. Record waste, We ran out and Count a delivery now open in a panel
  below the tiles, which asks "Who's this?" first when names are on, then shows
  the task, with Close. The waste recorder and "We ran out" gained an in-page
  option (`embedded`) for this; elsewhere they open as before.
- **"We ran out" no longer says** "Tell your manager something is gone. This
  doesn't change stock; a manager confirms it." (removed everywhere).

`pnpm access:check` now checks that the task opens below the tiles with no
pop-up and without that sentence, that waste opens there with no side sheet,
and that Close (or the form's own Cancel) ends the task.

## Development site release (hosted, 2026-12-07)

The owner asked to preview these screens on the development site, after
confirming the scope: these screens before review, #106–#108, and migrations
0059–0060.
- Candidate: `3fc7957`, uploaded as version `2a651524`, with the same settings
  and secrets as the version it replaced (`7f003eee`); Clover sync off.
- Before: full database export and restore point; a rehearsal on a copy kept
  all 2,683 rows and matched a fresh database (471 schema objects).
- Cutover: maintenance page 05:59:28–05:59:39 UTC (11 seconds); final export;
  migrations applied; the after-export kept all 2,683 rows, added four empty
  tables, matched a fresh database, ledger 61, integrity and foreign keys
  clean.
- After: pages, unknown addresses, security headers and signed-out API answers
  checked from outside; the sign-in page loads in Chrome at laptop and phone
  sizes with no errors.
- Rollback: deploy `7f003eee` again (it ignores the new tables).
- Two code-only updates followed, each with the same settings and no
  migration: the dark-mode fix `757dfc9` as `f7193986` (06:20 UTC) and the
  owner's review changes `1edf200` as `2d986f5f` (17:30 UTC). The owner then
  said the screens look good.

## Not covered

- Counting stock by Staff (S5).
- Safari and Firefox.
