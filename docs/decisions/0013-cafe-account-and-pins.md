# Decision: one account per café, with PINs

- Status: accepted by the owner on 2026-11-29; implementation in steps
- Date: 2026-11-29
- Roadmap: [Café account and PINs](../CAFE_ACCOUNT_ROADMAP.md)
- Replaces, once built: the account, invitation and session rules of
  [decision 0001](0001-m2-authentication.md) for everyday café use
- Changes: the rule in [decision 0011](0011-reliable-stock-levels.md) that
  employees can't count stock

## Context

Today each person has an account and is invited to a company as owner,
manager or employee. Everyone is signed out after one hour. Most cafés share
one tablet, so this doesn't fit how they work.

MarginEdge, for comparison, has personal logins for managers and owners, and
a shared tablet for staff that opens with a 4-digit PIN and hides financial
data. This is from its release notes and search summaries of its help pages,
which could not be opened.

## Decisions

1. **One account per café**, with one email and password. The email must be
   an inbox only the owner reads, because resets go there.
2. **Three levels on every device.**

   | Level   | Opens with  | Can do                                                                                                          |
   | ------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
   | Staff   | Nothing     | See stock, and recipes without prices; count stock; receive deliveries; record waste; report run-outs           |
   | Manager | Manager PIN | Also orders, suppliers, products and recipes, paused sales, costs and reports, and correcting or undoing counts |
   | Owner   | Owner PIN   | Also spending limits, PINs and devices                                                                          |

3. **Two kinds of sign-in.** Signing in asks which one this is.
   - **Café tablet:** stays signed in and opens at Staff.
   - **My own device** (a phone or laptop): email, password, then the Manager
     or Owner PIN. It stays signed in, and asks for the PIN again when it
     locks.
4. **One shared manager PIN,** and one owner PIN. The owner changes the
   manager PIN when a manager leaves.
5. **Staff tap their name** for counts and waste, with no PIN. The owner can
   turn this off.
6. **Staff counts need no approval.** A count far from what Pantrack expects
   asks "Are you sure?", saves, and is flagged on the manager's Home.
   Managers can undo any count.
7. **Account changes need the password and the owner PIN together:** email,
   password, connecting or disconnecting Clover, and closing the account. A
   forgotten owner PIN is reset only through the café email, never with the
   password, because managers will know the password.

## Safeguards

- **The server enforces levels.** A request above the session's level is
  refused, not just hidden. A café account is always "owner" in the
  membership table, and many database rules check only that. So the level
  must limit the role everywhere the server reads one, with a test for every
  route.
- **Idle lock.** Manager and Owner fall back to Staff after 5 minutes without
  use on a tablet, and 15 on an own device.
- **Wrong PINs.** Five in a row pause PIN entry on that device, for longer
  each time, with a limit across the whole café too. The owner is told.
- **PIN storage.** Only a keyed, salted hash is kept, using a server secret.
  The manager PIN has at least 4 digits and the owner PIN has 6. They must
  differ, and simple ones such as 1234 are refused.
- **Devices.** A tablet's session is its own random token, stored hashed. It
  can be disconnected by the owner, ends after long disuse, and never holds
  the password. Changing the password signs out every device.
- **Records.** Each action keeps the device, the level and any tapped name. A
  tapped name is a note, not proof of who it was.

## Consequences

- **A shared manager PIN can't prove which manager approved an order.** That
  is acceptable while nothing is sent to suppliers. Before real supplier
  ordering or spending is turned on, approval must name a person. This is a
  gate on those features, which stay off.
- **Anyone holding the tablet can record Staff actions.** They can be undone.
- **Existing accounts and invitations are kept but hidden,** so this can be
  reversed and more than one location stays possible. A member's role still
  caps what they can do.
- The one-hour sign-out ends for café devices.

## Settled by the owner on 2026-11-29

- **Costs:** managers and the owner see all of them: order prices, stock value
  and waste cost, and drink cost and profit. Staff see none.
  - **One exception (2026-12-08):** Staff can add and see supplier invoices,
    prices included ([decision 0017](0017-supplier-invoices.md)). Everything
    else stays without prices for Staff.
- **A count is "far off"** when it is more than 25% and more than one everyday
  unit (such as a bag or a carton) from what Pantrack expects. To be tuned in
  the pilot.
