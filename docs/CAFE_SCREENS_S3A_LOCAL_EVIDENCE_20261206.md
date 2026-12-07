# Café sign-in screens (S3a) — evidence

Recorded: 2026-12-06. Branch: `workstream-c/s3-signin`. Step S3, first half,
of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md)
([decision 0013](decisions/0013-cafe-account-and-pins.md)), after
[devices](CAFE_DEVICES_S2A_LOCAL_EVIDENCE_20261203.md) and
[PINs](CAFE_PINS_S2B_LOCAL_EVIDENCE_20261204.md). The owner tried and
**approved** the screens on the development site on 2026-12-06. The hosted
release is recorded separately below.

## What changed

- **Setting up** ([screens](../src/components/workspace/cafe-access.tsx)):
  the café's owner account, signed in with its password, sets the café PINs
  (Manager and Owner, each typed twice, checked as typed) and then this
  browser as **Café tablet** or **My own phone or laptop**, with a name. If the
  password is more than 5 minutes old it asks for it again. Once a café has
  PINs, signing in with the password leads straight here and it can't be
  skipped; before that the owner starts it from Devices & PINs ("Not now"
  goes back).
- **The PIN pad:** a number pad with dots, typing also works. It says how many
  tries are left and, when paused, how long the pause lasts, with the keys
  switched off until then.
- **Level and Lock** in the top bar, on the full workspace and the staff
  screen: Staff with Unlock, or Manager/Owner with Lock. While unlocked, use
  (a tap or key) is reported at most once a minute, and the screen returns to
  Staff when the idle lock passes, as the server does.
- **Devices & PINs** (Settings, Owner only, `/devices`): signed-in devices with
  "This device" and last use, Disconnect with a confirmation, change the
  Manager PIN, change the Owner PIN (needs the current one), and wrong-PIN
  pauses in the last week. Home shows the owner a notice when there were any.
- On a café device, café creation, renaming and members are hidden; the café
  list already shows only its café.
- **Server:** the café list also returns this sign-in's device, level, lock
  time and idle length, and per café whether it has PINs and whether this
  sign-in may set things up; the devices list adds the week's pauses. The PIN
  rules moved to [`pin-rules.ts`](../src/lib/pin-rules.ts) so the screens and
  the server share them. No migration.

## Tests

- [`scripts/cafe-access-check.mjs`](../scripts/cafe-access-check.mjs)
  (`pnpm access:check`) uses the **built** site in Chrome with a fake sign-in
  provider:
  - laptop: sign in, make a café, set up PINs from Devices & PINs (an easy PIN
    is refused as typed), own device, Staff, unlock as Owner, the page lists
    "This device" and the PIN forms;
  - tablet: password sign-in at a café with PINs goes straight to setup and
    can't skip it; Café tablet; a wrong PIN shows "4 tries left"; Manager;
    Manager can't open Devices & PINs; Lock; the idle lock after 6 minutes;
    five wrong PINs pause the pad;
  - the owner sees the pause on Home;
  - phone: someone with only the password ends at Staff, can't see the PIN
    forms, and the server refuses an Owner PIN change;
  - no sideways scrolling at tablet and phone sizes; no page errors.
- [`tests/cafe-pins.mjs`](../tests/cafe-pins.mjs) now also checks what the
  screens are told: pauses by device and café-wide, the device's level, kind,
  idle length and lock time, and who may set up.

Mistakes found and fixed before approval: on a phone the staff screen's top
row scrolled sideways; the setup buttons looked switched off; the device name
box spaced its letters like a PIN; a café device offered Members & ownership.
The first full run also found five spots breaking the screen update rules
(state set in effects, the clock read while drawing), fixed in `b5fcc89`.

## Verification (local)

On `b5fcc89`, with the source committed and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 203 suites |
| `pnpm db:check` | Passed: 59 migrations; none new |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 27 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |
| `pnpm access:check` | Passed |

This pull request then merged `main` (#103, #104: the Clover pilot token and
pilot releases), which touch none of these files; its CI runs everything again.

## Development site release (hosted, 2026-12-05)

The owner asked for the changes on the development site, after confirming the
scope: everything merged since the last release (#96–#102), these screens
before review, and migrations 0057–0058.
- Candidate: `b5fcc89`, uploaded as version `7f003eee`, with the same
  settings and secrets as the version it replaced (`dc8e0297`); Clover sync
  off.
- Before: full database export and restore point; a rehearsal on a copy of
  that export kept all 2,657 rows and matched a fresh database (465 schema
  objects).
- Cutover: maintenance page 06:41:59–06:42:10 UTC (11 seconds); final export;
  migrations applied; the after-export kept all 2,657 rows, added three empty
  tables, matched a fresh database, ledger 59, integrity and foreign keys clean.
- After: pages, unknown addresses, sign-in, security headers and signed-out API
  answers checked from outside; the sign-in page loads in Chrome at laptop and
  phone sizes with no errors.
- Rollback: deploy `dc8e0297` again (it ignores the new tables).

## Not covered

- Resetting a forgotten Owner PIN by email (S3b).
- Staff screens rebuilt for a tablet (S4) and counting without approval (S5).
- Safari and Firefox.
