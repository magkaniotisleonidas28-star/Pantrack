# Switching over to café accounts (S6) — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/s6-switch-over`, based on `main` at
`8a67ff3`. The last step of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md):
"New cafés get one account; invitations are hidden; existing cafés set PINs at
next sign-in", done when "existing test cafés move with no data lost; it can be
switched back". Decision 0013: "Existing accounts and invitations are kept but
hidden, so this can be reversed." Local evidence only; no release.

## What changed

- **One setting, `PANTRACK_CAFE_ACCOUNTS`**
  ([`cafe-accounts.ts`](../src/lib/cafe-accounts.ts)). Only the exact value
  `enabled` turns it on. It is on in [`wrangler.jsonc`](../wrangler.jsonc) for
  the development site and the pilot, and in the pilot's pinned settings
  ([`pilot-release.mjs`](../scripts/pilot-release.mjs)). Setting it to
  `disabled` and releasing switches back. No migration; no data is changed in
  either direction.
- **PINs first.** With it on, the café's owner account signed in with its
  password at a café without PINs goes straight to "Create the café PINs",
  with no "Not now" ([portal](../src/components/workspace/company-portal.tsx)).
  That is the same for a new café, made with that one account, and for an
  existing café at its next sign-in. Café devices and invited members are not
  sent there; cafés that already have PINs work as before.
- **A new café goes straight to setup.** Making or renaming a café now returns
  the same details as the café list (`pins`, `canSetUp`)
  ([route](../src/app/api/companies/route.ts)); before, a new café's setup
  only appeared after a reload.
- **Invitations off.** With it on, the server refuses to create or accept an
  invitation ([`memberships.ts`](../src/lib/memberships.ts)), with "Invitations
  are off: each café uses one account, with PINs for managers and the owner."
  The members screen hides the invitation form and list
  ([members](../src/components/workspace/members-panel.tsx)). Existing members
  keep their access, capped by their role, and can still be changed or
  removed; waiting invitations are kept untouched.
- **Switched off**, everything is as before this step: PIN setup can be put off,
  and invitations are made, listed and accepted.

## Tests

- [`tests/m2-security.mjs`](../tests/m2-security.mjs): an invitation made while
  off; switched on, the café list says so, a new invitation and accepting the
  waiting one are refused (409) and members can still be listed, with the
  invitations and memberships tables unchanged; switched back, the same waiting
  invitation is accepted.
- [`tests/pilot-release.mjs`](../tests/pilot-release.mjs): the pilot runs with
  café accounts on, and its settings are still pinned.
- [`pnpm switch:check`](../scripts/cafe-switch-check.mjs) (new) on the built
  site with the setting on: making a café goes straight to "Create the café
  PINs" with no "Not now"; reloading (the next sign-in at an existing café
  without PINs) does the same; the server refuses an invitation; setting the
  PINs and this laptop opens the café at Owner level; the café's products,
  stock records, members and invitations are the same before and after.
- [`pnpm access:check`](../scripts/cafe-access-check.mjs) runs with the setting
  off and now also checks that PIN setup can be put off ("Not now"), the
  switched-back behaviour.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, all passing on the first full run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (209 test suites) |
| `pnpm db:check` | passed |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (no new migration) |
| `pnpm test:local` | passed |
| `pnpm a8:check:browser` | passed |
| `pnpm headers:check` | passed |
| `pnpm addresses:check` | passed |
| `pnpm products:check` | passed |
| `pnpm access:check` | passed (setting off) |
| `pnpm switch:check` | passed (setting on) |

## Moving the development site's test cafés

Nothing moves data: on release, the owner account of each test café on the
development site is asked for PINs at its next password sign-in. Cafés that
already have PINs see no change. Releasing needs the owner's go-ahead.

## Rollback

Set `PANTRACK_CAFE_ACCOUNTS` to `disabled` (or revert the merge) and release.
No data was changed, so members, invitations, PINs and devices are as they were.
