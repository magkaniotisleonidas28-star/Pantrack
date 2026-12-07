# Staff names (S4b) — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/s4b-names`, based on `main` at
`aa7b362`. It is **local evidence only**: nothing was deployed. It is the second
part of step S4 of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md).
[Decision 0013](decisions/0013-cafe-account-and-pins.md): "Staff tap their name
for counts and waste, with no PIN. The owner can turn this off", and "each
action keeps the device, the level and any tapped name. A tapped name is a
note, not proof." The owner chose on 2026-12-06: ask as each task starts, allow
Skip.

## What changed

- **Migration 0060** adds `cafe_staff_names` (one listed name per spelling per
  café; removed names are kept for history), `cafe_staff_settings` (names on
  or off; on unless the owner switched them off) and `cafe_entry_names` (who an
  entry says made it). Nothing existing changes.
- **The list** ([code](../src/lib/staff-names.ts),
  [route](../src/app/api/staff-names/route.ts)): everyone at the café can read
  it, since the tablet shows it; managers and the owner add and remove names
  (up to 50, 40 characters each); only the owner switches names on or off.
- **Recording** happens in one place, the shared route gate
  ([authorization](../src/lib/authorization.ts)): when a waste entry
  (`/api/waste`, `/api/waste/entries`), a run-out report or a delivery count
  succeeds, it records the device, the level and the name sent in the
  `X-Pantrack-Staff-Name` header (a listed name's id, or `skip`). The name is
  copied, so removing it later keeps the record. A name counts only while
  listed, for that café, with names on. Each entry is recorded once (by its
  operation id), and a failed entry records nothing. Stock counts join in S5.
- **Staff names page** (Settings, managers and owner, `/staff-names`): the
  list, the owner's switch, and recent entries with when, what, who (or
  "Skipped"/"No name"), device and level.

## Tests

- [`tests/staff-names.mjs`](../tests/staff-names.mjs): Staff read the list but
  not who did what; managers and the owner add (trimmed, once per spelling,
  length, 50 names) and remove; only the owner switches names; each café has
  its own list. Through the real route gate: a tapped name, Skip, no header, a
  removed name, an unknown name, another café's name, an employee's own
  account, a refused entry, other actions, a repeated entry, and names
  switched off. Managers see entries with the device's name.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs) lists the new route
  (51 routes, 303 calls) and its no-prices check covers it.
- [`pnpm access:check`](../scripts/cafe-access-check.mjs): on the built site
  the owner adds a name and switches names off and on.

To check the test itself, recording was switched off once, and the names
switch ignored once; the test failed each time.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 207 suites |
| `pnpm db:check` | Passed: 61 migrations; 0060 applies to a fresh database |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed: 0060 applied locally through Wrangler |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 28 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |
| `pnpm access:check` | Passed |

## Not covered

- The tablet's "Who's this?" buttons, which send the name (S4c).
- Stock counts (S5).
- Hosted use.
