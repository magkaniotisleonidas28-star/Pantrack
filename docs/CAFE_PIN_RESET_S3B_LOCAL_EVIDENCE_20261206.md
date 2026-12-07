# Owner PIN reset by email (S3b) — local evidence

Recorded: 2026-12-06. Branch: `workstream-c/s3b-pin-reset`, based on `main` at
`3178a68`. It is **local evidence only**: nothing was deployed. It finishes
step S3 of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md): decision 0013
says a forgotten Owner PIN "is reset only through the café email, never with
the password, because managers will know the password".

## What changed

- **Asking** ([code](../src/lib/cafe-pin-reset.ts)): "Forgot the Owner PIN?"
  on the PIN pad and the Owner PIN form. Anyone at the café may ask; the email
  goes only to the café's owner account. Pantrack asks the sign-in provider
  (Supabase) to send its "Magic Link" email, which Pantrack uses for nothing
  else. At most 3 an hour per café, counted in one database statement before
  sending, so requests at once can't pass it. The screen names the address in
  part (o•••@example.com).
- **The link** opens `/auth/callback?…&type=pin`, which says "Reset the Owner
  PIN" (read on the server). Confirming signs that browser in through the
  provider and records a reset for **that sign-in only**, good for 15 minutes.
- **Choosing the new PIN:** that sign-in sees "Choose a new Owner PIN" (6–8
  digits, twice, different from the Manager PIN). The new PIN is saved only
  while the reset is unused and in time, and the same database write uses it
  up and records `pin.reset`. A PIN that is refused (too easy, same as the
  Manager PIN) doesn't use it up. Devices open as Owner go back to Staff. Then
  the browser goes on to set itself up as a tablet or own device.
- **Migration 0059** adds `cafe_pin_resets` (sign-in hash, account, created,
  expires, used). Rollback is a forward migration dropping it.
- The [setup guide](M2_SETUP.md#supabase-dashboard-configuration) has the
  Magic Link template.

## What the owner sets up

In each Supabase project Pantrack uses (Authentication → Email Templates →
Magic Link), the template from the setup guide. Until then, the email Supabase
sends links to Supabase's own page, and the reset can't be completed. Supabase's
built-in email service sends only a few emails an hour; a custom email service
(SMTP) lifts that.

## Tests

[`tests/cafe-pin-reset.mjs`](../tests/cafe-pin-reset.mjs), with the real
sign-in code and a fake provider:
- a café with no Owner PIN can't ask;
- a staff device asks; one email to the owner account only, address shown in
  part; 5 more at once → 2 sent, 3 refused (3 an hour);
- the password alone, and a device, can't reset;
- the link signs in once (a second use is refused) and its sign-in is told how
  long it has;
- a PIN equal to the Manager PIN, or too easy, is refused without using up the
  reset;
- two resets at once: one wins, one is refused, one `pin.reset` record;
- the old Owner PIN stops working, the new one works, the Manager PIN is
  unchanged, and devices open as Owner went back to Staff;
- a reset past 15 minutes, and a link opened on a manager's own account,
  can't reset;
- no PIN is stored readable.

[`pnpm access:check`](../scripts/cafe-access-check.mjs) adds the journey on
the built site: "Forgot the Owner PIN?" on the laptop, the link opened in a
new browser, a mismatch shown, the new PIN saved, on to device setup, and the
laptop back at Staff with the old PIN refused and the new one working. The
test site's fake provider now answers email links too.

[`tests/session-levels.mjs`](../tests/session-levels.mjs) now lists the new
code among the files that read café memberships: it finds the owner account's
email for the link and decides no access. The first full run caught that it
was missing.

Mistakes found and fixed before this was finished:
1. Two resets in the same millisecond recorded `pin.reset` twice (the losing
   one matched the winner's time). Each step now runs only if the step before
   it changed a row in that write.
2. The link page chose its heading in the browser only, so the server and the
   browser drew different text (React error 418). The server now reads the
   link type.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 206 suites |
| `pnpm db:check` | Passed: 60 migrations; 0059 applies to a fresh database |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed: 0059 applied locally through Wrangler |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 27 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |
| `pnpm access:check` | Passed |

## Not covered

- A real email: the provider is faked. The owner's Supabase template is
  needed before it works online.
- Hosted use.
