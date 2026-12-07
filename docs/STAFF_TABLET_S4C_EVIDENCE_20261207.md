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

## Not covered

- Counting stock by Staff (S5).
- Safari and Firefox.
