# Decision: stock alerts inside Pantrack

- Status: accepted by the owner on 2026-12-07; implementation in steps
- Date: 2026-12-07
- Roadmap: step R2 ([plan](../STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r2--low-stock-and-run-out-alerts))
- Builds on: reliable stock levels ([decision 0011](0011-reliable-stock-levels.md)),
  "We ran out" reports (R1c), supplier delivery rhythm (R1d), suggested levels
  (R1e) and the café account ([decision 0013](0013-cafe-account-and-pins.md))

## Context

Today a café learns that something is running low only by opening Pantrack and
looking at Stock or Home. The R2 outline (agreed 2026-11-20) was: "running low"
uses the same rule as the restocking suggestions; alerts say "will probably run
out by Thursday" rather than claiming an item is empty, and a real "empty" comes
from "We ran out" reports; one daily summary plus an urgent alert; a list inside
Pantrack and a daily email; each person chooses whether they receive alerts.

Two things changed since then:
- **One account per café** (decision 0013): there is one café email, and people
  are told apart by level (Staff, Manager, Owner), not by personal accounts.
- **Pantrack cannot send its own email yet.** It only sends sign-in emails
  through its sign-in provider. A daily email needs an email-sending service and
  the café-facing domain, both planned before charging.

## Decisions (owner, 2026-12-07)

1. **First, alerts inside Pantrack.** An Alerts list on Home with a count in the
   menu. The daily email comes later, once the domain and an email service are
   set up, as its own step with the owner's go-ahead and its own monthly cost.
2. **Two kinds of alert in the first version:**
   - **Will run out soon:** a product will probably run out before its next
     delivery could arrive, using the same measured daily use and supplier
     delivery days as the restocking suggestions (decision 0011). The wording
     gives a likely day ("will probably run out by Thursday"), never a claim
     that it is empty.
   - **Ran out:** someone tapped "We ran out" for a product, until a manager
     confirms or dismisses it.
   Counts to check and paused sales stay on Home's To do list, not as alerts.
3. **Managers and the owner see alerts**, at Manager or Owner level; Staff on the
   tablet don't. Alert details never include prices or costs.

## How "will run out soon" is worked out

- **Days left** = what Pantrack thinks is on hand ÷ the measured everyday use
  (the same figure the restocking suggestions use).
- **Soonest delivery** = today + the supplier's delivery days (R1d). With more
  than one supplier, the shortest.
- **Urgent** when the stock will probably run out before the soonest delivery,
  even if ordered now. **Running low** when it will probably run out before the
  next regular order would arrive (delivery days + days between orders).
- **Not enough to say:** products without measured use or a delivery schedule
  get no projection; they still show as Out or Running low on Stock, as today.

## Safeguards

- Alerts read existing records; they never change stock or orders.
- The server decides who may read them (Manager and Owner levels only), with
  tests for every level, anonymous and another café.
- An alert goes away by itself when the situation changes (a delivery arrives,
  a count shows more, a report is resolved); there is nothing to clear by hand
  in the first version.

## Later

- **Daily email and urgent email (R2b):** needs the domain, an email service
  chosen by the owner, its secrets entered by the owner, and a record of what
  was sent so nothing is sent twice.
- Phone notifications and text messages remain later options with their own
  costs.
