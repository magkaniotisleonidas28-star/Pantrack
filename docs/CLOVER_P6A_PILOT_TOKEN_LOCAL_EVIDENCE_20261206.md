# Clover P6a: the pilot café's own Clover token — local evidence

Recorded: 2026-12-06. Branch: `workstream-b/p6a-clover-pilot-token`, based on
`main` at `ce68936`. It is **local evidence only**:
- nothing was deployed, and no hosted setting or secret was changed;
- no Clover account (sandbox or live) was contacted; Clover was a local mock;
- no sale was imported, and Clover sales sync stays off on every hosted site.

This is step P6a of the
[Clover pilot connection roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md),
following [decision 0014](decisions/0014-clover-pilot-merchant-token.md), which
the owner accepted on 2026-12-06.

## Before

- **Connecting needed the live app.** Connect Clover only worked through
  Clover's sign-in (OAuth). Every action except Disconnect needed the live
  Clover app's ID and secret, which the pilot site doesn't have yet.
- **Every read needed both OAuth tokens.** Each Clover read expected an access
  token and a refresh token, so a token the café made itself couldn't be used.

## What changed

- **Pilot settings** ([settings](../src/lib/clover-pilot-token.ts)). There are
  three new secrets:
  - `CLOVER_PILOT_MERCHANT_TOKEN`;
  - `CLOVER_PILOT_COMPANY_ID`;
  - `CLOVER_PILOT_MERCHANT_ID`.

  The feature is off unless all three are set, along with
  `CLOVER_ENVIRONMENT=production` and the encryption key. It never works on the
  sandbox or the development site. [`.env.example`](../.env.example) lists the
  names with no values.
- **What is stored** ([Clover token handling](../src/lib/clover.ts)).
  - **Fingerprint only:** a token connection is an ordinary Clover connection
    row. Its encrypted secret holds only a fingerprint (a one-way hash) of the
    token; the token itself is never stored.
  - **Every read checks it first:** the café and merchant must still match the
    settings, and the token must still match the fingerprint. Otherwise
    Pantrack stops before contacting Clover: "The café's Clover token changed
    or is switched off. Use Verify again."
  - **No refresh:** a token connection is never refreshed.
  - **A refused token:** if Clover refuses it (401), Pantrack records the
    existing "Clover access was removed" notice
    ([P4](CLOVER_P4_ACCESS_REMOVED_LOCAL_EVIDENCE_20261125.md)).
- **Connect with café's Clover token** ([logic](../src/lib/clover-pilot-check.ts),
  [route](../src/app/api/clover/route.ts)), an owner-only action on
  `/api/clover`:
  - **Refused without contacting Clover:**
    - another café;
    - a café connected through Clover sign-in;
    - a Clover account already connected to another café;
    - a Clover request in progress.
  - **The checks** (GET requests only):
    1. Clover's merchant details must return the expected merchant ID.
    2. One small read each of orders, items and payments must work.
  - **When a check fails:**
    - a 401 or 403 on the merchant, or a different merchant, gives "This token
      can't read the expected Clover account";
    - a 403 on a read names the missing permission;
    - Clover busy, errors, redirects, unexpected replies, timeouts and network
      failures each give a plain message.

    In every case nothing is saved.
  - **On success:**
    - the connection is saved;
    - an earlier "access removed" notice is cleared;
    - the audit log records `clover.pilot_token_verified`.

    **No sales starting point is set.**
  - **Verify again** replaces only the connection that was checked, so
    nothing saved in the meantime is overwritten.
- **Check recent paid orders**, an owner-only, read-only action. It works only
  for a token connection.
  - **What it reads:** Clover's 5 most recent paid orders (one list request),
    then each order's details with lines, modifiers, payments and refunds.
  - **What it returns:** for each order:
    - ID, times, payment state, order state and total;
    - each line's item and name, with its modifiers;
    - payments with their result and amount;
    - refunds.

    Customer, employee, card, tender and note details are dropped.
  - **How Pantrack would read it:** each order runs through Pantrack's existing
    order reader and is shown as "Sale (n lines)", "Pause: reason" or "Skip
    (not paid)". Nothing is recorded.
- **Load menu and recipe links work without the live app.** These actions
  used to need the live app's keys. A token connection doesn't; Clover sign-in
  still does.
- **Screen** ([Clover connection](../src/components/workspace/clover-connection.tsx)).
  Only the configured café sees a "Connect with the café's own Clover token
  (pilot)" box. Once connected, it shows:
  - **Verify again**;
  - **Check recent paid orders**, with a table to compare against Clover;
  - a note that sales aren't imported with the café's token.

  The status answer adds `authKind` and `pilotTokenAvailable`, which is true
  only for the configured café.
- **Unchanged:** Clover sign-in, the callback, sales sync, the 10-minute check,
  Clover notices and every Clover sign-in connection. Connecting the live app
  later for the same merchant replaces the token connection and keeps recipe
  links.

No migration and no new route.

## Tests

[`tests/clover-pilot-token.mjs`](../tests/clover-pilot-token.mjs) runs
`/api/clover`, the OAuth callback and the 10-minute check, against all
migrations and a mocked Clover. It proves:

- **Only the configured café:**
  - another café of the same owner sees `pilotTokenAvailable: false` and is
    refused both actions without any Clover request;
  - pointing the settings at another café can't move the merchant there.
- **Owner only:**
  - signed out: 401;
  - manager, staff, and an owner at Manager or Staff level: 403, with the
    status read refused too;
  - a cross-site request or another origin: 403.
- **Wrong merchant and missing permissions:**
  - a merchant 401, 403 or different ID is refused;
  - a 403 on orders, items or payments names Orders, Inventory or Payments;
  - nothing is saved in any of these cases.
- **Clover failures:** busy (429), 503, a redirect, a reply that isn't JSON, the
  wrong shape, a network error and a timeout are each refused, and nothing is
  saved.
- **The token never leaks.** It is never in an answer, a log line or the
  stored row.
- **Connecting:**
  - exactly 4 GET requests;
  - the connection is stored as production with the right merchant;
  - no sales starting point;
  - one audit entry;
  - the status shows `authKind: 'pilot_token'`, no OAuth expiry times and sync
    off;
  - Load menu works with the café token and no refresh.
- **Check recent paid orders:**
  - 1 list and 4 detail requests, all GETs to `api.clover.com`, asking for
    paid orders, newest first, limit 5;
  - an order with a modifier reads as a sale;
  - a custom amount reads as "Pause: clover_custom_amount";
  - an unpaid order reads as "Skip";
  - a detail with a different ID reads as paused;
  - an invalid ID is not requested;
  - no customer, employee, card, tender or note details in the answer;
  - sales events, their states, inventory events and sync state are unchanged.
- **A changed, removed or redirected token:**
  - a new token, a removed token, another café or another merchant stops
    Check recent paid orders and Load menu before any Clover request;
  - no "access removed" notice is recorded for these;
  - the sandbox setting makes the feature unavailable;
  - **Verify again** with the new token works and keeps recipe links.
- **A token the café deleted:**
  - a 401 records `access_refused`, which the status shows;
  - verifying again clears it.
- **Sync stays off:** with `PANTRACK_CLOVER_SYNC_ENABLED=enabled` and
  production, the 10-minute check skips and Sync now is refused. Stock is
  unchanged.
- **Clover sign-in is unchanged:**
  - the live app's sign-in for the same merchant replaces the token connection
    and keeps recipe links;
  - the café token is then refused for that café, and so is the order check;
  - the sign-in tokens still refresh and never use the café token.
- **Disconnect:** removes the connection and keeps recipe links. The order
  check then says "Connect Clover first".

The existing Clover tests also pass unchanged: connection, access removed,
10-minute check, B6 local, adapter contract and session levels.

## Commands (run in this worktree on 2026-12-06)

- `pnpm install --frozen-lockfile`: the installed packages were older than the
  lockfile. It changed only `node_modules`.
- **Full pipeline**, run with the intended files staged and nothing changed
  until it finished:
  - `pnpm typecheck`: passed;
  - `pnpm test`: passed (204 suites);
  - `pnpm db:check`: passed;
  - `pnpm build`: passed;
  - `pnpm db:migrate:local`: passed;
  - `pnpm test:local`: passed.

  The `_ZodError` text in the log comes from `product-removal.mjs`, which
  passed.

## Not proved here

Clover's real behavior is not proved:
- that a café-made token reads `/v3/merchants/{id}`;
- what Clover returns for a wrong-merchant token or a missing permission;
- that the `paymentState=PAID` filter and newest-first order work.

The pilot session checks these, with the owner's go-ahead, and records them
separately as pilot evidence.

## Pilot site read-only check — 2026-12-06

The owner authorized this check on 2026-12-06. It is **pilot-site evidence**,
separate from the local evidence above. Only read-only Wrangler commands and
one plain HTTPS request were used; nothing on the pilot site changed.

| What | Found |
| --- | --- |
| Front page, not signed in | 302 to a Cloudflare Access sign-in page: the site is behind Access |
| Worker | `pantrack-pilot`. The current deployment, made 2026-12-06 08:07 UTC, is the version tagged `ce68936` ("Pantrack pilot release ce68936…"), the `main` commit this branch is based on |
| Handlers | `fetch` and `scheduled` |
| Settings | `APP_ORIGIN=https://pilot.pantrack.app`, `PANTRACK_CLOVER_SYNC_ENABLED=disabled`, `PANTRACK_EXACT_INVENTORY_PREVIEW=enabled`. **`CLOVER_ENVIRONMENT` is not set**, so the site uses `sandbox`, the default |
| Secret names (values never read) | `AUTH_ENCRYPTION_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`. **There is no `VENDOR_ENCRYPTION_KEY`, Clover app secret or pilot token secret** |
| Database | `pantrack-pilot-db`. `wrangler d1 migrations list --remote` showed none to apply, so all 59 migrations (0000–0058) are applied |
| Counts (read-only query, 0 rows written) | 1 company; 0 Clover connections, sync states and access-removal notices; 0 sales events |

**What it means.** Before the token can be used, the pilot site needs this
branch released, plus:
- `CLOVER_ENVIRONMENT=production`;
- `VENDOR_ENCRYPTION_KEY`;
- the three pilot secrets.

Each of these is an outside step that needs the owner's go-ahead. No existing
Clover connection would block connecting.

## Rollback

Use **Disconnect** first, then revert this branch. No migration was added.
Disconnect must come first: the old code can't read a token connection, so its
Clover screen wouldn't load while one exists.

## Next

Each step needs the owner's go-ahead at the time:
1. Check what `pilot.pantrack.app` runs, read-only.
2. Release this code to the pilot site.
3. The café creates a read-only token for Merchant, Orders, Inventory and
   Payments.
4. The owner enters the three secrets in Cloudflare.
5. The owner connects and checks 5 recent paid orders against the Clover
   dashboard.
6. Record the result as pilot evidence.

Sales import for this café is a later task.
