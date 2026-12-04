# Café devices (S2a) — local evidence

Recorded: 2026-12-03. Branch: `workstream-c/s2-devices`, based on `main` at
`b2458fa`. It is **local evidence only**: nothing was deployed. It is the
first half of step S2 of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md)
([decision 0013](decisions/0013-cafe-account-and-pins.md)). The second half,
S2b, adds PINs, wrong-PIN pauses and the idle lock.

## What changed

- **Migration 0057** adds one table, `cafe_devices`: the café, the account,
  tablet or own device, a name, a hash of the device's token, the account's
  sign-in epoch, and when it was set up, last used and disconnected. Nothing
  existing changes. Going back means dropping the table; any devices then stop
  working and their browsers sign in with the password again.
- **Setting up a device** (`POST /api/devices`, `register`): the café's owner
  account, signed in with its password in the last 5 minutes. One database
  write creates the device and ends that password sign-in, so the browser keeps
  only the device's random token. The provider's token was stored only inside
  the ended sign-in. At most 20 devices per café.
- **A device's sign-in** ([code](../src/lib/cafe-devices.ts)) is checked
  before the password sign-in. It is **Staff level** and reaches **one café
  only**: the shared role check refuses any other café, and the café list
  shows only that one. It ends when:
  - the owner disconnects it, or it signs itself out (the normal Sign out
    button included);
  - it hasn't been used for 30 days. Use is recorded at most every 5 minutes;
  - the account's password changes, or a reset is under way (the same
    sign-in epoch that ends password sign-ins);
  - the account is no longer in the café.
- **Listing and disconnecting** devices need Owner level (new `devices`
  route family). Until PINs arrive, that means a password sign-in.
- The cookie is `__Host-pantrack-device`, HttpOnly, SameSite=Lax and Secure.
  It lasts up to 400 days in the browser; the server's own limits end it
  sooner.

## Tests

[`tests/cafe-devices.mjs`](../tests/cafe-devices.mjs) uses the real sign-in
code with a fake sign-in provider, on a database built from every migration:
- setting up a tablet clears the password cookie, ends the password sign-in
  and records it. The device's token is found in no table, only its hash;
- the device is Staff, café a only, even though the account also owns café b;
  it can't list, set up or disconnect devices;
- only the owner account with a fresh password can set one up; a manager's
  account, a password older than 5 minutes, and bad input are refused. Two
  set-ups from one password sign-in at once make one device;
- the owner lists and disconnects devices, but not another café's; a device
  signs itself out, and the normal Sign out ends it;
- 29 days unused still works, 31 days doesn't; "last used" is written at most
  every few minutes;
- leaving the café, a password reset under way, and a finished password
  change each end it;
- the 21st device is refused; devices ended by the password change don't
  count or show;
- a database outage is reported as one, not as signed out.

[`tests/session-levels.mjs`](../tests/session-levels.mjs) now lists the
devices route (50 routes) and calls it at each level.

Two mistakes were found and fixed before this was finished:
1. Devices ended by a password change still counted toward the 20-device
   limit and appeared in the list.
2. With no device cookie, the device check still read the site's configured
   address. Where that isn't set, as in two of the checks, a signed-out visitor
   got "unavailable" instead of "please sign in". It now returns early, as the
   password sign-in does, and the device test covers it.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 202 suites |
| `pnpm db:check` | Passed: 58 migrations; 0057 applies to a fresh database |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed: 0057 applied locally through Wrangler |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |

## Not covered

- PINs, raising a device to Manager or Owner, wrong-PIN pauses and the idle
  lock (S2b).
- Screens for setting up and managing devices (S3). Without them, nothing in
  the app creates a device yet.
- A real browser keeping the device cookie on the built site; hosted use.
