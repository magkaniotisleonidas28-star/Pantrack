# Decision: expiry dates and reminders

- Status: accepted by the owner on 2026-12-08; implementation in steps
- Date: 2026-12-08
- Roadmap: step R3 ([plan](../STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r3--expiry-dates-and-reminders))
- Builds on: stock alerts inside Pantrack ([decision 0015](0015-stock-alerts.md)),
  waste recording, and the café account levels ([decision 0013](0013-cafe-account-and-pins.md))

## Context

Pantrack knows how much of each product is on hand, but not how old it is. A
café finds out that milk or pastries went off only when someone looks. The R3
outline (agreed 2026-11-20) was: dates are recorded when a delivery arrives;
perishable items get "keeps for N days"; reminders come through the alerts; and
an expired item can be recorded as waste in one tap.

Many products never expire in practice (cups, lids, sugar packets), so the owner
asked that expiry be optional for each product.

## Decisions (owner, 2026-12-08)

1. **Optional for each product.** A product has no expiry until a manager or the
   owner sets **"Keeps for N days"** on it. Products without it behave exactly as
   today.
2. **Dates come from deliveries.** Each delivery of a product that keeps for N
   days gets the date delivery day + N. Whoever records the delivery can type the
   date printed on the package instead, when it differs.
3. **Opened items are not tracked.** Only delivery dates; nobody has to mark when
   something is opened.
4. **Reminders:** **Use soon** from 2 days before the date, and **Expired** from
   the date itself, with one tap to record what's left as waste ("Spoiled /
   expired", amount filled in and editable).
5. **Who sees them:** managers and the owner in the Alerts list on Home (with the
   other alerts), and **Staff on the tablet** in a short **Use first / Throw
   out** list. No prices or costs are shown at any level.

## How "what's left of a delivery" is worked out

Pantrack doesn't know which carton was used, so it assumes the oldest stock is
used first:

- What is on hand now is counted as coming from the newest deliveries first.
- A delivery is still on the shelf only for the part that the newer deliveries
  don't account for. Once everything from it is assumed used, its reminder goes
  away by itself.
- Stock already on hand when "Keeps for N days" is switched on has no known date;
  dates start with the next delivery.
- A count that shows less stock reduces what's left, oldest delivery first.

## Safeguards

- Reading reminders never changes stock. Recording an expired item as waste is
  the normal waste entry, with the same permissions and history.
- The server decides who may read and change what: managers and the owner set
  "Keeps for N days"; every level reads the reminders; recording waste keeps its
  existing permission. Tests cover each level, signed-out requests and another
  café.
- A typed date is checked (a real date, not far in the past or years ahead) and
  kept with who typed it.

## Later

- Reminders by email go with the daily alert email (R2c), once the domain and an
  email service are set up.
- Tracking "keeps N days once opened" can be added later if cafés ask for it.
