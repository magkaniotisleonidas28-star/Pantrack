# Decision: a café-made Clover token for the pilot check

- Status: accepted by the owner on 2026-12-06; implementation in step P6a
- Date: 2026-12-06
- Roadmap: [Clover pilot connection](../CLOVER_PILOT_CONNECTION_ROADMAP.md), step P6a
- Amends: [decision 0012](0012-clover-pilot-connection.md), for the pilot café
  only, until its approved live Clover app is connected

## Context

Decision 0012 connects the pilot café through an approved **live Clover app**
and Clover's sign-in (OAuth). That app is not approved yet. The café has agreed
to a test and can make a **read-only API token** in its own Clover dashboard,
which it can delete at any time.

Before any sales come into Pantrack, we want to prove two things with the
café's real Clover account:
- the token reads the right Clover merchant;
- Clover returns the order details Pantrack needs: line items, modifiers,
  payment status and refunds.

What the code did before this step (checked on `main` at `ce68936`):
- **Connecting needs the live app.** Connect Clover only works through
  Clover's sign-in. It needs the live app's ID and secret, and Pantrack keeps
  an access token and a refresh token.
- **Every Clover read needs both tokens.** A token with no refresh token can't
  be used.
- **Sales sync only runs on Clover's sandbox.** A live (production) connection
  can't import sales.
- **No Clover notices.** Clover only sends notices to an app, so a café token
  gets none.

## Decisions

1. **Pantrack may use a token the café made itself, for this pilot only.** The
   owner confirmed this on 2026-12-06, and the café has given permission to
   test.
2. **The token is a pilot-site secret, tied to one café.**
   - **Where it lives:** three secrets on `pilot.pantrack.app`, typed straight
     into Cloudflare by the owner:
     - `CLOVER_PILOT_MERCHANT_TOKEN`;
     - `CLOVER_PILOT_COMPANY_ID`;
     - `CLOVER_PILOT_MERCHANT_ID`.
   - **Why the IDs are secrets too:** the merchant ID identifies a real café, so
     neither ID goes into repository config.
   - **Out of Pantrack's own records:** the token never passes through the
     browser, Pantrack's API or its database. Pantrack keeps only an encrypted
     fingerprint of it.
   - **No token screen:** there is no screen for typing a token in.
3. **Read only, checked at connect.**
   - **Who:** only the owner of the configured café can connect.
   - **Merchant check:** Pantrack confirms the token reads the expected Clover
     merchant.
   - **Permission check:** Pantrack makes one small read each for orders, items
     and payments.
   - **On failure:** a wrong-merchant token or a missing permission is refused,
     and nothing is saved.
   - **Read access only:** the café gives the token **read** access to
     Merchant, Orders, Inventory and Payments only. The owner checks this in
     Clover's token settings. Pantrack never tries a change to prove it.
4. **A first check of 5 recent paid orders, with nothing imported.**
   - **What the owner sees:** times, totals, line items, modifiers, payment
     status and refunds, with item and modifier names, plus how Pantrack would
     read each order.
   - **What is left out:** customer, card, employee, tender and note details are
     never shown.
   - **Nothing is kept or changed:** the orders are not stored, and stock is not
     changed.
5. **No sales import in this step.**
   - **No starting point:** Pantrack sets no sales starting point for this
     connection.
   - **Sync stays off:** the rule that sales sync only runs on the sandbox is
     unchanged.
   - **A later task turns imports on:** for this café only, with a starting
     point after opening counts, once recipe links and Not tracked marks are
     ready.
6. **Changing, removing or switching off the token.**
   - **Changing the token:**
     1. The café makes a new token.
     2. The owner replaces the secret.
     3. The owner clicks **Verify again** in Pantrack.
     4. The café deletes the old token.

     Until the new token is verified, Pantrack reads nothing.
   - **A deleted token:** Clover refuses the next read, and the owner sees
     **Clover access was removed — reconnect**.
   - **Switching off:** any one of these stops reads:
     - **Disconnect** in Pantrack;
     - deleting the pilot secrets in Cloudflare;
     - the café deleting the token in Clover.
7. **OAuth stays the target.**
   - **Sign-in unchanged:** Clover's sign-in flow and saved connections don't
     change.
   - **No overwriting:** a café connected through Clover's sign-in can't be
     switched to a token.
   - **Upgrade path:** when the live app is approved, connecting it for the same
     merchant replaces the token connection and keeps all recipe links. The
     café then deletes its token.
8. **Every outside step still needs the owner's go-ahead,** each time:
   - checking what the pilot site runs;
   - releasing this code there;
   - the café creating the token;
   - the owner entering the secrets;
   - connecting and checking orders.

## Alternatives considered

- **A screen for the owner to type the token in.** The café owner could change
  the token without Cloudflare, but the token would pass through the browser
  and Pantrack's API. It would also be a new way for secrets to arrive, and any
  café could use it unless more limits were added.
- **Wait for the live app.** This is safest, but Clover's review time is not
  stated, and the order details can be checked sooner.
- **Turn on sales import at the same time.** This is too early: recipe links
  and opening counts are not ready, and a connection made weeks early could
  pull old sales into stock.

## Consequences

- **No migration:** step P6a is local code, tests and an evidence record, with
  no schema change.
- **Revocation shows up late:** with a token, Clover sends no notices, so a
  deleted token is noticed at the next read.
- **Pilot only:** the token method is for this one café on the pilot site.
  Other cafés and the development site are unchanged.
- **Separate acceptance:** pilot acceptance is still M11/B9. Supplier submission
  and automatic purchasing stay off.
