# Café account levels (S1) — local evidence

Recorded: 2026-12-03. Branch: `workstream-c/s1-levels`, based on `main` at
`0da5649`. It is **local evidence only**: nothing was deployed. It is step S1
of the [café account roadmap](CAFE_ACCOUNT_ROADMAP.md), from
[decision 0013](decisions/0013-cafe-account-and-pins.md).

## The problem it solves

A café account is always `owner` in the membership table. Once a tablet can
be at Staff level (S2–S3), every server check that reads that role would let
Staff do an owner's work. So the session's level must cap the role
everywhere the server reads one.

## What changed

- **Levels** ([rules](../src/lib/session-level.ts)): Staff caps the role at
  employee, Manager at manager, and Owner leaves it as it is. A level never
  raises a role, so a staff member's own account stays an employee.
- **The session carries a level** ([auth](../src/lib/auth.ts)). Until PINs
  arrive in S2, every password session is Owner, so existing accounts work as
  before. A user object without a level (only in older tests) counts as Owner
  in the same way.
- **One role check** ([company access](../src/lib/company-access.ts)) now
  takes the session, not just its user ID, so the level can't be left out. It
  returns the capped `role` and the account's own `memberRole`. All 30 callers
  were updated; one, which looks up *another* member's role when changing
  members, uses `memberRole`.
- **The café list** returns the capped role, so screens show what the server
  allows. Creating or renaming a café, and accepting an ownership transfer,
  need Owner level.
- **Owner-only purchasing** now needs Owner level twice: at the route (new
  `spending-limits` family and `spending` permission; over-limit approve and
  hold actions use it) and inside the
  [spending limits](../src/lib/d1-po-cart-spending-limits.ts),
  [confirmations](../src/lib/d1-po-cart-confirmations.ts) and
  [authorizations](../src/lib/d1-po-cart-authorizations.ts) services, which
  read the membership table themselves. Only an Owner-level session sees
  limit amounts.

No schema change. Database triggers still check membership roles; they sit
behind the route checks, which now use the capped role.

## Code that reads memberships directly

Every such file is listed in the test with the gate that protects it, and
the test fails when a new one appears. Besides the shared check, the members
and café routes, and the three owner-only services above, they are
purchasing-preview services (cart, purchase orders, documents, suppliers,
schedules, deliveries). Each needs at most owner-or-manager, and every route
reaching it requires manager or above through the shared gate (deliveries
counting requires employee, as the service does). Those features stay off.

## Tests

[`tests/session-levels.mjs`](../tests/session-levels.mjs):
- lists all 49 API routes: 39 through the shared gate (with their family),
  3 with their own check, and 7 without a session (sign-in, webhooks,
  scheduler, register and internal worker secrets). The source of every
  exported handler is checked to pass through the gate it is listed with;
- calls every café route, for every method and the actions that change the
  permission, signed out, from another café, and with the café account at
  Staff, Manager and Owner: 264 calls. The expected permissions per level are
  written out from the decision, not taken from the code;
- a staff member's own account at Owner level stays an employee;
- the workspace hides orders from a Staff-level session (an answer shaped by
  role uses the capped role);
- the café list, café creation, members and Clover webhook setup at each
  level;
- the three owner-only services refuse Manager and Staff and hide limit
  amounts from a Manager.

To check the test itself, two protections were removed one at a time (the
level in `companyAccess`, and in the spending limits service); the test
failed each time.

Two existing tests now expect a manager's over-limit review and spending
limits request to be refused at the route, with the general message, rather
than by the service.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 201 suites |
| `pnpm db:check` | Passed; no new migration |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |
| `pnpm addresses:check` | Passed |
| `pnpm products:check` | Passed |

The first pull request run failed on Windows only: the test built file paths
with `\`, so route names didn't match its list. It now builds them with `/`
everywhere. Only the test changed; it passes here, and the pull request
checks run it on Windows and Linux.

## Not covered

- Nothing sets a level below Owner yet; that is S2 (PINs and devices) and S3
  (sign-in screens).
- Staff counting stock is S5; counts still need Manager.
- Hosted use.
