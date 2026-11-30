# Page addresses — local evidence

Recorded: 2026-11-30. Branch: `workstream-c/page-addresses`, based on `main`
at `4394df4`. It is **local evidence only**: nothing was deployed. It is the
third small fix from the owner's product review of 2026-11-28
([list](CAFE_ACCOUNT_ROADMAP.md)).

## The finding

Every page had the same address. Refreshing went back to Home, and the back
button left Pantrack.

## What changed

- **Addresses** ([list](../src/lib/workspace-address.ts)): each page and
  sub-page has one, such as `/inventory/recipes`, `/orders` and `/setup`. Any
  other address is still "not found". The browser tab shows the page's name.
- **Back and forward** change the page inside Pantrack. vinext's own handling
  fetches the page again and starts it over, which lost an unfinished order in
  testing. A short script in the page head, carrying the
  [security nonce](SECURITY_HEADERS_LOCAL_EVIDENCE_20261130.md), lets Pantrack
  act first. It does nothing outside the workspace.
- **Signing in** returns to the page whose address was opened, on this site
  only.
- **A page someone doesn't have,** such as a manager opening Payment methods,
  says it isn't available. The server's own permission checks are unchanged.
- **The café:** an address that names a café keeps naming the one chosen.
  Switching café keeps you on the same page, where it used to go to Home.
- **Clover and Stripe** returns open Setup and Payment methods as before.

There is no API, permission or schema change. Going back is reverting the
change; saved addresses would then be "not found".

## Tests

[`tests/workspace-address.mjs`](../tests/workspace-address.mjs): every page
and menu item has its own address that leads back to it; unknown addresses;
opening and returning; sign-in never returns to another site; the early
script.

[`pnpm addresses:check`](../scripts/page-addresses-check.mjs) uses the
**built** site in Chrome, with the
[simulator](../scripts/built-site-simulator.mjs) now shared with
`headers:check`:
- 19 pages open from their address and survive a refresh;
- back and forward across pages keep an unfinished order, with nothing loaded
  again, and close an open review;
- pressing the same menu item twice adds no extra step back;
- signing in at `/products` comes back to it;
- Clover's failed return, changing café, a manager at owners' addresses, and
  the phone tab bar.

Three mistakes were found and fixed before this was finished: back losing the
unfinished order, a manager at an owners' supplier address seeing the wrong
page, and the address `//` counting as Home.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 199 suites |
| `pnpm db:check` | Passed; no new migration |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |
| `pnpm addresses:check` | Passed |

## Not covered

- **Employees** keep one address until their screens are rebuilt (step S4).
- **Unfinished sales entries** are still cleared on leaving the Sales page, as
  with the menu.
- Dialogs and single records (one order, one recipe) have no address.
- Stripe's return is covered by the fast test only.
- Safari and Firefox. Hosted use.
