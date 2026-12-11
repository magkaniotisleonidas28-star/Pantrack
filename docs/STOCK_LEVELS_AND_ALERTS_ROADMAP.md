# Stock levels, alerts, expiry and invoices — roadmap

Owner request, 2026-11-20: four ideas, discussed first and then planned and
built one at a time.

1. **R1 — Reliable stock levels:** allow for the inaccuracy of estimates, so
   things don't run out before Pantrack says to reorder.
2. **R2 — Low-stock and run-out alerts:** remind people when items are
   running low, and when something is about to run out.
3. **R3 — Expiry dates and reminders:** for perishable items.
4. **R4 — Supplier invoices:** process and store invoices from supplier
   orders.

The owner agreed this order on 2026-11-20. R1 makes the numbers trustworthy
before R2 sends alerts based on them. R3 reuses the R2 alerts and the delivery
records. R4 is the largest and needs its own decisions about cost, privacy and
how long to keep records.

Each step is one reviewable outcome, with tests and an evidence record. Nothing
here sends orders to suppliers, and every new screen runs on fictional local
data until the owner authorizes a hosted trial.

## R1 — Reliable stock levels

Owner choices on 2026-11-20:
[decision 0011](decisions/0011-reliable-stock-levels.md).
- Pantrack suggests and a person approves.
- Balanced by default (runs short about 1 delivery cycle in 20).
- Levels come from real usage and each supplier's delivery rhythm.
- Everyone can report "We just ran out".

| Step | Outcome | Schema? | Done when |
| --- | --- | --- | --- |
| R1a | Decision 0011 and this plan | No | Owner reviewed and merged |
| R1b ([evidence](R1B_USAGE_ACCURACY_LOCAL_EVIDENCE_20261120.md)) | **Usage and accuracy, read only.** In a new Inventory → Usage & accuracy section: measured everyday use between counts, recorded use (sales and waste), the unrecorded gap as a percentage, how far off the estimate was at each recent count, and "Not enough history yet" where data is thin. Calculated from existing records; nothing is saved | No | Pure calculation module with tests for deliveries between counts, opening counts, unit conversions, gaps and thin data; company and role tests on the read; browser check on desktop and phone |
| R1c ([evidence](R1C_RUN_OUT_REPORTS_LOCAL_EVIDENCE_20261120.md)) | **"We just ran out".** Any role can report it from the stock list or the Waste page. Owners and managers see open reports and can confirm one as a count of zero, or dismiss it | Yes (run-out reports; new narrow permission) | Anonymous, wrong-company and role tests; a report never changes stock; confirming uses the existing count path; duplicate taps are idempotent |
| R1d ([evidence](R1D_DELIVERY_RHYTHM_LOCAL_EVIDENCE_20261120.md)) | **Delivery rhythm per supplier.** Owners and managers record "order every N days" and "delivery takes N days" on each supplier | No (stored in the versioned supplier profile) | Versioned like other supplier details; validation (order every 1–60 days, delivery 0–60 for same-day); role tests; existing supplier lists and order drafts unchanged |
| R1e part 1 ([evidence](R1E_SUGGESTED_LEVELS_LOCAL_EVIDENCE_20261121.md)) | **Suggested levels at Balanced.** Each product with enough history, a supplier link and a delivery schedule shows a suggested level with a plain explanation; owners and managers choose **Use this level**, which saves a new restocking-settings version | No | Arithmetic tests (steady and uneven use, run-out step-up, longest schedule, rounding, missing inputs); the accepted level and measured daily use are saved, other settings kept; stale and repeated requests are handled; role tests; browser check |
| R1e part 2 ([evidence](R1E2_CAUTION_IGNORE_LOCAL_EVIDENCE_20261121.md)) | **Caution choice and Ignore.** A café-wide caution setting (Balanced by default; Cautious and Lean) and a per-product override; Ignore hides a suggestion until its numbers change | Yes (caution setting; suggestion decisions) | Each caution level's arithmetic; Ignore remembered until the suggestion changes; role tests; browser check |
| R1f | **Owner trial and acceptance** | Hosted only with the owner's authorization | Over about 4 weeks of real use: run-out reports, count differences and accepted suggestions are reviewed with the owner |

Handoffs: R1b, R1c and R1e touch workstream A's restocking modules
(`d1-replenishment-settings`, `d1-replenishment-review`, inventory
quantities). R1d touches the purchasing supplier list (workstream C). Each
change adds its own module and test rather than reshaping those files, and is
coordinated with whoever is active on workstream A.

How the spare amount is sized (R1e): spare = a caution factor × how much daily
use varies × the square root of the days covered (delivery days plus days
between orders). The factors are 1.04 for Lean (about 1 in 7), 1.65 for
Balanced (about 1 in 20) and 2.33 for Cautious (about 1 in 100). A run-out
report in the last 4 weeks raises the suggestion by one step, for example from
Balanced to Cautious, for that product only.

## R2 — Low-stock and run-out alerts

Owner choices on 2026-12-07: [decision 0015](decisions/0015-stock-alerts.md).
- Alerts inside Pantrack first; the daily email after the domain and an email
  service are set up.
- Two kinds: **will run out soon** (same rule as the restocking suggestions) and
  **ran out** ("We ran out" reports).
- Managers and the owner see them; Staff don't.

| Step | Outcome | Schema? | Done when |
| --- | --- | --- | --- |
| R2a | Decision 0015 and this plan | No | Owner reviewed and merged |
| R2b | **Alerts in Pantrack.** An Alerts list on Home and a count in the menu, for managers and the owner: "will probably run out by …" (urgent before the soonest delivery, running low before the next regular order) and "ran out" reports, each with a link to act (order, count, review) | No | Projection tests (days left, soonest delivery, several suppliers, no use or no schedule); role, anonymous and wrong-café tests; never changes stock; browser check on desktop and phone |
| R2c | **Daily and urgent email.** One summary a day and an urgent email when something will run out before a delivery could arrive | Likely (what was sent) | Needs the domain, an email service and the owner's go-ahead; nothing sent twice; a café can turn it off |

R2b is built and owner-approved on a local preview (2026-12-08,
[evidence](R2B_ALERTS_LIST_LOCAL_EVIDENCE_20261208.md)): Home shows the 5 most
pressing alerts with "Show all" for the rest. Next: R2c, once the domain and an
email service are set up.

## R3 — Expiry dates and reminders

Owner choices on 2026-12-08: [decision 0016](decisions/0016-expiry-dates.md).
- Optional for each product: **Keeps for N days** after delivery.
- Each delivery's date = delivery day + N, or the printed date typed instead.
- Opened items aren't tracked.
- **Use soon** 2 days before, **Expired** on the day, with one tap to record it
  as waste.
- Managers and the owner see them in Alerts; Staff see a **Use first / Throw
  out** list on the tablet. No prices.

| Step | Outcome | Schema? | Done when |
| --- | --- | --- | --- |
| R3a | Decision 0016 and this plan | No | Owner reviewed and merged |
| R3b | **Keeps for N days and delivery dates.** Managers and the owner set or clear "Keeps for N days" in a product's panel; recording a delivery of such a product saves its date (calculated, or the typed printed date) with the delivery | Yes (delivery dates) | Saved together with the delivery or not at all; a retried delivery doesn't add a second date; Staff can't change the setting; role, anonymous and wrong-café tests; typed dates checked |
| R3c | **Reminders in Alerts.** "Use soon" and "Expired" for what's left of each dated delivery (oldest used first), each with **Record as waste** (reason and amount filled in) | Yes (cleared deliveries) | Projection tests (newest first, counts, several deliveries, no dates); one-tap waste uses the normal waste entry; reading changes nothing; browser check |
| R3d | **Use first / Throw out on the tablet.** Staff see the same reminders, without prices, and can record expired items as waste | No | Staff, Manager and Owner level tests; browser check on the tablet |

R3b is built and owner-approved on a local preview (2026-12-08,
[evidence](R3B_DELIVERY_DATES_LOCAL_EVIDENCE_20261208.md)): "Keeps for N days"
in the product panel and a use-by date saved with each delivery (migration
0063). Next: R3c, the reminders in Alerts.

R3c is built and owner-approved on a local preview (2026-12-08, [evidence](R3C_EXPIRY_REMINDERS_LOCAL_EVIDENCE_20261208.md)):
"Use soon" and "Expired" in Alerts, each with **Record waste**. It needed a small
table (migration 0064): recording the waste marks the delivery as cleared, so the
reminder goes away even when less than the estimate was found. Next: R3d, the
tablet list.

R3d is built and owner-approved on a local preview (2026-12-08,
[evidence](R3D_TABLET_EXPIRY_LOCAL_EVIDENCE_20261208.md)): **Use first / Throw
out** above the Staff tablet's tiles, with Throw out recording the waste. No
migration. R3 is complete; next: R4 supplier invoices, decided with the owner
first.

## R4 — Supplier invoices

Owner choices on 2026-12-08: [decision 0017](decisions/0017-supplier-invoices.md).
- Photos (one per page) or a PDF or image file; email forwarding and supplier
  feeds later.
- Attached to the supplier's delivery that day, not to an order.
- Staff, managers and the owner add and see invoices, prices included (the one
  exception to "Staff see no prices"); managers and the owner confirm.
- Kept 7 years from the invoice date, then removed automatically.
- AI reading under a $10 a month cap, on wherever a reader is set up (no
  switch: the owner's change, 2026-12-10); a person always confirms.
- Confirming updates the ticked price changes in one step.
- Flags: price went up, billed more than arrived, different item, doesn't add
  up.

| Step | Outcome | Schema? | Done when |
| --- | --- | --- | --- |
| R4a | Decision 0017 and this plan | No | Owner reviewed and merged |
| R4b | **Add and view invoices.** Every level adds photos or a file with the supplier and day, and sees the café's invoices; managers and the owner can remove an unconfirmed one added by mistake | Yes (invoices, their files; private file storage) | Files stay private to the café; photos re-encoded on the device; size and page limits; a retried upload adds no second invoice; role, anonymous and wrong-café tests, with invoices as the one place Staff receive prices; browser check on desktop, phone and tablet |
| R4c | **Lines and confirming, with a fake reader.** Lines (item, quantity, unit, price, line total) filled in by a local fake reader or typed; matched to the café's products, unmatched lines held for a person ("not stock" for fees); **Doesn't add up** and **Different item** flags; managers and the owner confirm | Yes (lines, readings, confirmations) | Matching only to the café's own products; a reading never saves by itself; arithmetic tests (rounding, fees, tax, totals); repeated confirm is idempotent; Staff can't confirm; browser check |
| R4d | **Compare and update costs.** **Price went up** and **Billed more than arrived** against that day's recorded deliveries; the confirm screen lists ticked price changes, saved through the normal product save | Likely no | Comparison tests (no delivery recorded, several deliveries, pack and unit conversions); only ticked lines change costs, with history; no second change on retry; browser check |
| R4e | **Cap and real reader.** Reading is on wherever a reader is set up (no switch, the owner's change on 2026-12-10); an invoice is read the first time a manager or the owner opens it; $10 a month cap checked on the server before each reading; the real reader on the owner's OpenAI account. Two parts: the cap with the fake reader, then the real reader | Yes (spending) | Cap tests with the fake; the paid reader runs only with the owner's fresh go-ahead for each test run; cost and accuracy recorded on fictional or owner-supplied invoices |
| R4f | **Removal after 7 years.** Files and lines past their date are removed by the scheduled job; cost changes already made stay | Yes (migration 0070: removal records, and the rules that allowed no deletion) | Removal tests at the boundary; never touches another café or a newer invoice; removal is recorded |
| R4g | **Owner trial and acceptance** | Hosted only with the owner's authorization | Private storage set up on the hosted site; a few weeks of real invoices reviewed with the owner |
| R4h | **Add to stock from an invoice** (the owner's choice, 2026-12-10). After confirming, the invoice offers to add what arrived to stock, with amounts filled in from its lines; a person checks them and confirms before anything is saved. Products already recorded that day are skipped, so nothing is counted twice; the delivery is dated on the invoice's day | No (the existing stock receipts make each delivery single-use) | Only the checked amounts are added; nothing for products not counted in stock, already recorded or removed; units converted as in R4d or left for a person; a retry adds nothing twice; level, anonymous and wrong-café tests; browser check |

Handoffs: R4b adds file storage like the order documents' (workstream C4);
R4d changes product prices through the existing product save (C1 costs); the
Staff price exception touches `tests/session-levels.mjs` and the catalog's
price filtering, which must stay strict everywhere else.

R4b is built and owner-approved on a local preview (2026-12-09,
[evidence](R4B_ADD_VIEW_INVOICES_LOCAL_EVIDENCE_20261209.md)): an **Invoices**
page in the menu and an **Invoices** tile on the Staff tablet, with a big **Add
invoice** button (photos, one per page, or one PDF; the supplier picked from a
names-only list or typed; the delivery day). Managers and the owner remove an
unconfirmed invoice added by mistake. Files are kept in private storage, which
exists only locally for now: invoices stay off on hosted sites until the owner
authorizes a private storage area (`PANTRACK_INVOICES` and an `INVOICE_FILES`
bucket). Migration 0066. Next: R4c, lines and confirming with a fake reader.

R4c is built and owner-approved on a local preview (2026-12-10,
[evidence](R4C_INVOICE_LINES_LOCAL_EVIDENCE_20261210.md)): each invoice's lines
(item, quantity, unit, price, line total) and invoice total, filled in by the
local test reader (`PANTRACK_INVOICE_READER=fake`) or typed by a manager or the
owner, matched to the café's own products or marked **Not stock**; the
**Different item** and **Doesn't add up** flags; confirming by managers and the
owner (different items first; "Confirm anyway?" when it doesn't add up). Staff
see the lines and prices, read-only. Waiting invoices show as **Check N
invoices** on Home and a count next to **Invoices**. Migration 0067. Next: R4d,
comparing with deliveries and updating costs on the confirm step.

R4d is built and owner-approved on a local preview (2026-12-10,
[evidence](R4D_INVOICE_COSTS_LOCAL_EVIDENCE_20261210.md)): each product on an
invoice is compared with the café's price (**Price went up**) and the deliveries
recorded that day in the café's time zone (**Billed more than arrived**, which
asks "Confirm anyway?"; products not counted in stock skip it, the owner's
choices), with buying units, measures and packs converted and anything else
left alone. Confirming lists every differing price, ticked, and saves the
ticked ones with the confirmation in one batch, each with a kept history row.
It needed a migration after all (0068: price-change history and the
confirmation's delivery check). Deliveries are still recorded separately.
Next: R4e, the cap and real reader.

R4e part 1 is built locally (2026-12-10,
[evidence](R4E_INVOICE_READING_CAP_LOCAL_EVIDENCE_20261210.md)): the first time
a manager or the owner opens an invoice with no lines, it is read (the owner's
choice); opening it again shows that reading instead of paying for another.
Reading has no switch (the owner's change): it runs wherever a reader is set up,
under each café's **$10 a month** cap, which the server and the database check
before every reading; a failed reading keeps its reserve. Only the local fake
reader exists so far. Migration 0069. Next: R4e part 2, the real reader on the owner's OpenAI
account. The owner also added R4h, adding stock from a confirmed invoice.

R4e part 2 is built locally (2026-12-10,
[evidence](R4E_INVOICE_READER_OPENAI_LOCAL_EVIDENCE_20261210.md),
[setup](INVOICE_READING_OPENAI_SETUP.md)): the OpenAI reader on the owner's key
(`PANTRACK_INVOICE_READER=openai`, `OPENAI_INVOICE_API_KEY`), one request per
reading with nothing kept at OpenAI, sending the pages and the café's product
names and units only. The most a reading can cost is worked out before sending
($0.059 for 8 photos, $0.077 for an 8-page PDF, under the $0.10 reserve); a PDF
whose pages can't be counted, or anything that could cost more, isn't sent and
costs nothing. As the owner asked, no screen shows what reading costs (part 1
had a spending line for the owner); developers track it, and at the cap an
invoice says "Reading is paused until next month." Checked with a pretend
connection. Then the owner's paid test on this computer read 4 made-up invoices
(two photos, two PDFs, 30 lines) with every amount and total right, for $0.014
in all. Next: R4f, removal after seven years; real invoices are tried in the
owner trial (R4g).

R4f is built locally (2026-12-10,
[evidence](R4F_INVOICE_REMOVAL_LOCAL_EVIDENCE_20261210.md)). The 15-minute job
removes an invoice once its kept-until day (the delivery day seven years on) is
over everywhere: its pages, lines, readings, reading costs, confirmation and
recorded price changes. Product costs it changed stay. Each removal is recorded
with only ids and dates, and the database refuses any removal that isn't
recorded or comes early. Migration 0070. Without private storage the job does
nothing, so hosted sites are unchanged. Next: R4h, adding stock from a confirmed
invoice; R4g, the owner trial, needs hosted storage first.

R4h is built locally (2026-12-10,
[evidence](R4H_INVOICE_STOCK_LOCAL_EVIDENCE_20261210.md)); the owner approved the
screen in a live preview. A confirmed invoice shows managers and the owner an
**Add to stock** box where stock is counted: each product counted in stock,
filled in with the whole buying units its lines come to, to check, change or
untick before adding. Products recorded that day or counted since are shown but
skipped; lines that don't come to whole units say to add them in Stock. Each is
a normal delivery dated noon on the invoice's day (or now, for today's), with
its use-by date, and a reference per café, invoice and product so nothing is
added twice. "gal" on a line now counts as the "gallon" a product is bought by.
No migration. Next: R4g, the owner trial, which needs hosted storage first.
