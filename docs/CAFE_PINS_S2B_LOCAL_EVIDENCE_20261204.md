# Café PINs (S2b) — local evidence

Recorded: 2026-12-04. Branch: `workstream-c/s2-pins`, based on `main` at
`d702615`. It is **local evidence only**: nothing was deployed. It is the
second half of step S2 of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md)
([decision 0013](decisions/0013-cafe-account-and-pins.md)), after
[devices](CAFE_DEVICES_S2A_LOCAL_EVIDENCE_20261203.md).

## What changed

- **Migration 0058** adds `cafe_pins` (one row per PIN) and
  `cafe_pin_attempts` (every try), and five columns to `cafe_devices`: the
  level a PIN opened, when it was last used at that level, and the wrong-try
  pause state. Two small triggers keep a device's level to Staff, Manager or
  Owner. Nothing existing changes; every device starts at Staff.
- **Storing PINs** ([code](../src/lib/cafe-pins.ts)): HMAC-SHA-256 over a
  random salt, the café, the level and the PIN. The key is derived from the
  server's `AUTH_ENCRYPTION_KEY`, so the database alone can't be used to guess
  PINs, and no new secret is needed. Checking compares every stored PIN so the
  time taken doesn't hint which one was close. A PIN is never written to a log,
  a response or the security record.
- **Which PINs:** Manager 4–8 digits, Owner 6–8, different from each other.
  Refused as too easy: one digit repeated, a straight run up or down (wrapping,
  such as 7890), a repeated pair or triple, and a short list of the most common
  PINs.
- **Setting them:** the first time, both at once, from a password sign-in on
  the café's owner account within the last 5 minutes. After that, only Owner
  level can change a PIN, and the Owner PIN also needs the current one. A
  forgotten Owner PIN will be reset by email in S3, never with the password.
  Devices opened with a PIN that changed go back to Staff.
- **Unlocking:** a PIN typed on a café device raises that device to Manager
  or Owner. It falls back to Staff after the idle lock: 5 minutes on a tablet,
  15 on own device. Only a PIN or the screen's "in use" report restarts the
  clock, so screens that refresh themselves don't keep a device open. The Lock
  action returns it to Staff at once.
- **Wrong tries:** five in a row pause the device for 1 minute, then 5, 15
  and 60. A right PIN starts both counts again. Across the café, 20 wrong tries
  in an hour pause PIN entry on every device until the oldest is an hour old.
  Each try is recorded as "pending" before it is checked, in one database
  statement that refuses it at the limit, so tries sent at once can't get past
  either limit. The owner is told through the security record (`pin.device_paused`,
  `pin.cafe_paused`); S3 shows it.
- **Password sign-ins in a café with PINs act at Staff.** Managers will know
  the password, so Manager and Owner come only from a PIN on a device. The
  café list shows the same. Cafés without PINs work as before. Setting up a
  device still works there, since it checks the owner account and a fresh
  password itself.

The [devices route](../src/app/api/devices/route.ts) gains `setPins`,
`changePin`, `unlock`, `lock` and `active`, and its list shows which PINs are
set. Rollback is a forward migration dropping the two tables and the columns.
Devices would then all be Staff, and password sign-ins act as before.

## Tests

[`tests/cafe-pins.mjs`](../tests/cafe-pins.mjs), using the real sign-in code
with a fake provider, on a database built from every migration:
- accepted and refused PINs;
- first-time setup: who may, both PINs, only once; no PIN in any table;
  hashes only;
- a password sign-in is Staff in café a (PINs) and Owner in café b (none), and
  the café list says so; setting up a device still works;
- Manager and Owner PINs raise only the device they were typed on, for its
  one café; Owner level lists devices, Manager level doesn't;
- the idle lock at 4½ and 5½ minutes on a tablet and 14½ and 15½ on own
  device; "in use" restarts it but doesn't reopen a locked device; plain reads
  don't keep it open; Lock;
- five wrong tries pause for 1 minute, then 5; the right PIN waits during a
  pause; a right PIN resets both counts;
- 12 tries at once on one device: only 5 are checked;
- 25 tries at once across 5 devices: only 20 are checked, a new device is
  paused even with the right PIN, the owner is told once, another café isn't
  affected, and the pause lifts after the hour;
- changing PINs: Manager level can't; must differ; devices opened with the old
  PIN go back to Staff; the Owner PIN needs the current one, and a wrong one
  counts as a wrong try;
- with a different server secret, stored PINs no longer match;
- a password change ends every device, unlocked ones too.

To check the test itself, two protections were removed one at a time: the
device limit on recording a try, and Staff for password sign-ins in a café
with PINs. The test failed each time.

The security test ([`tests/m2-security.mjs`](../tests/m2-security.mjs))
simulates a failed role lookup by recognising its query text. The lookup now
also reads whether the café has PINs, so its matcher was updated; the first
full run caught that.

The PIN test gives each request its own headers, as on Workers. With one
shared value, overlapping requests looked like the last device.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 203 suites |
| `pnpm db:check` | Passed: 59 migrations; 0058 applies to a fresh database |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed: 0058 applied locally through Wrangler |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |
| `pnpm addresses:check` | Timed out once in the full run, waiting for a page heading; then passed in three separate runs. This change does not touch page addresses |
| `pnpm products:check` | Passed |

## Not covered

- Screens: the PIN pad, first-time setup, Lock, "in use" reports, showing a
  pause to the owner, and resetting the Owner PIN by email (S3).
- Account changes needing the password and the Owner PIN together (email,
  password, Clover, closing the account): with S3 and S6.
- Old tries are kept; they are small, and pruning can follow.
- Hosted use.
