# Pantrack current status

Updated: 2026-12-12 for a clearer Sales history and marking all other Clover items Not tracked

This is the authoritative progress summary for Pantrack. It separates
work that has passed evidence checks from prototype features and future work.
Recorded acceptance uses development/fictional data and bounded provider sandbox
tests. No café pilot or production acceptance is claimed. The owner confirmed on
October 24 that the hosted app still contains test data.

For the short milestone and A/B/C checklists, use the
[plain-language progress guide](PROJECT_PROGRESS_PLAIN_LANGUAGE.md).

## Clearer Sales history — 2026-12-12

Sales are now named by their items, with Details showing each item's result and
what the sale took off stock, plus today's counts (taken off stock, Not tracked
only, paused). Replaced Clover copies are hidden, Show all works and Sales
history loads older sales. Owners and managers; Staff unchanged. No migration.
The owner approved it in a local preview and asked to release it with Mark all
others Not tracked. Local evidence only; mocked Clover
([evidence](SALES_HISTORY_DETAILS_LOCAL_EVIDENCE_20261212.md)).

## Mark all other Clover items Not tracked — 2026-12-12

On the pilot's first morning, 37 of 39 Clover orders paused only for menu items
the café isn't testing. One button, **Mark all others Not tracked**, now marks
every Clover item that isn't linked to a recipe (items only, never options),
each logged and undoable. Owners and managers. No migration. The owner approved
it in a local preview and asked to release it with the Sales history change.
Local evidence only; mocked Clover
([evidence](CLOVER_MARK_ALL_NOT_TRACKED_LOCAL_EVIDENCE_20261212.md)).

## Items list hides archived items — 2026-12-12

The owner asked to hide archived recipes. Deleting them would break past
sales and costs, which point at the recipe versions. **Recipes → Items** now
leaves archived items out by default, with a **Show archived (N)** button to
see them again. Screen only; no migration. The owner approved it in a local
preview. Local evidence only
([evidence](HIDE_ARCHIVED_ITEMS_LOCAL_EVIDENCE_20261212.md)).

## Clover pilot sales import (P7) — 2026-12-12

The owner asked for sales import on the pilot. Decided and built locally
([decision 0018](decisions/0018-clover-pilot-sales-import.md)): live import only
for the pilot café's own token; nothing is read until the owner chooses **Start
importing sales from now**; the pilot checks Clover every 10 minutes. No
migration. Local mocked-provider evidence only; not yet on the pilot
([evidence](CLOVER_PILOT_IMPORT_LOCAL_EVIDENCE_20261212.md)).

## Clover "slow down" replies — 2026-12-12

On the pilot, **Check recent paid orders** kept showing "Clover is busy" (Clover's
`429`). Clover allows each token 16 requests a second and 5 at once, and an
early retry lengthens its wait. Pantrack now waits out a short wait once,
spaces its requests 70 ms apart, and otherwise says how many seconds Clover
asked for. No migration. Local evidence only; mocked Clover
([evidence](CLOVER_RATE_LIMIT_LOCAL_EVIDENCE_20261212.md)).

## Stock loading and option saves within D1's query limit — 2026-12-11

The owner saw errors after changing an option, a slow site and repeated `503`
replies from the stock address on the hosted site. Found locally: loading
stock ran a database query per recipe and option version, and saving an option
set republished every item using it in one request, passing Cloudflare D1's
1,000 queries per request. Stock now loads in a fixed handful of queries (578 →
20 for 20 drinks), and a save updates up to 4 items while the screen updates
the rest one request each (14,498 → 312, then 75 each). No migration and no
look change. Local evidence only; the hosted site needs a release
([evidence](STOCK_READ_QUERY_LIMIT_LOCAL_EVIDENCE_20261211.md)).

## What to buy on New order — 2026-12-11

The last of the owner's four fixes, approved in a live local preview. New
order shows Suggested above the supplier lists: each orderable product that is
Out or Running low, with what's on hand, an amount that refills it to its
saved level (less what's on the way), Add and Add all. What to buy leaves the
menu; its old address opens New order, and Clover review sits at the foot of
New order. No migration and no server change. Checked with focused tests,
Playwright browser checks and the full local checks
([evidence](ORDER_SUGGESTIONS_LOCAL_EVIDENCE_20261211.md)). Local evidence
only. All four fixes are now done.

## Clover P6a on the pilot: connected; order check fixed — 2026-12-11

The owner entered the four pilot secrets, and the pilot café's own Clover token
**connected** on `pilot.pantrack.app`: it reads the right Clover account and can
read orders, items and payments
([pilot record](CLOVER_P6A_PILOT_TOKEN_SESSION_20261211.md)). **Check recent
paid orders** failed: Clover's live system refuses a `paymentState` filter,
and its order list shows every order as `OPEN` (only an order's own details say
`PAID`). The check now starts from the newest successful payments and reads
their orders' details, and the test's pretend Clover behaves like the live
system. Sales sync already reads each order's details. No migration. Pilot evidence for connecting; the fix is local until it is
released with the owner's go-ahead. Next: release, then compare 5 orders with
the Clover dashboard. Sales import stays off.

## Pilot config: waste reader setting and Clover secrets — 2026-12-11

A read-only check of `pilot.pantrack.app` found it running `dbfe93e`, with the
café's own Clover token code and no unapplied migrations, but none of the
Clover secrets yet. Two gaps are fixed:

- **The waste reader setting is kept.** `PANTRACK_WASTE_READER=openai` had been
  set on the pilot by hand, so the next `pnpm deploy:pilot` would have removed
  it. It is now in the pilot config, and `tests/pilot-release.mjs` checks it.
- **The setup guide lists all four secrets.** Connecting the café's token also
  needs `VENDOR_ENCRYPTION_KEY`, which the
  [pilot setup guide](PILOT_SETUP_GUIDE.md) left out. It now says how to make
  it and how to find the café's Pantrack ID.

No release and no secrets were changed.

## Add product, step 1 — 2026-12-11

The third of the owner's four fixes, approved in a live local preview. The
first step of Add product starts blank with grey examples, asks "How does it
come?" as taps guessed from the name plus what one holds, and picks the
category from a list. Only the name, supplier and how it comes are required;
the supplier's code (the owner's choice) and price can wait, and a product
without a code stays off the Order page until it has one. No migration.
Checked with focused tests, a Playwright browser check and the full local
checks ([evidence](ADD_PRODUCT_STEP1_LOCAL_EVIDENCE_20261211.md)). Local
evidence only. Next: What to buy merged into New order.

## Staff count: part bottles — 2026-12-10

The second of the owner's four fixes, approved in a live local preview. Staff
count a measured product bought in containers (syrup in bottles, beans in bags)
as full containers plus a tap for the open one: None, ¼, ½ or ¾ left, worked
out as the manager count does. Items (cups in sleeves) keep a loose-items box.
No server change and no migration; the "Are you sure?" check is unchanged.
Checked with focused tests (including a Staff count of 2½ bottles through the
route), a Playwright browser check and the full local checks
([evidence](STAFF_PART_BOTTLES_LOCAL_EVIDENCE_20261210.md)). Local evidence
only. Next: a simpler first step when adding a product.

## Staff screens: unit names, pumps first and containers — 2026-12-10

The first of four fixes the owner asked for after using the site, approved in a
live local preview. Staff recipe cards and the Staff count show unit names
instead of codes ("fl oz", not "fl_oz_us"). Where a product has a pump or scoop
size, Staff recipes show it first ("2 pumps", with "0.5 fl oz" beneath), as the
owner chose. The Staff stock list words amounts like the manager's ("2½
bottles", with "63.5 fl oz" beneath). Display only: no migration, no new data
sent to Staff, and still no prices. Checked with a focused test, a Playwright
browser check and the full local checks
([evidence](STAFF_UNITS_LOCAL_EVIDENCE_20261210.md)). Local evidence only.
Next: Staff count part bottles (¼, ½, ¾ left).

## Supplier invoices R4h: add to stock from an invoice — 2026-12-10

A confirmed invoice now offers to add what arrived to stock, built locally and
approved by the owner in a live preview. Managers and the owner see an **Add to
stock** box where stock is counted: each product counted in stock with the
whole buying units its lines come to (as R4d converts units), ticked, to change
or untick before anything is saved. Products recorded that day or counted since
are shown but skipped; lines that don't come to whole units are left for the
Stock page. Each product becomes a normal delivery dated noon on the invoice's
day in the café's time zone (or now, for today's), with its calculated use-by
date. A reference per café, invoice and product means a retry, a second tab or
a second person adds nothing twice. Staff, other cafés and signed-out people
are refused. R4d's unit matching now reads "gal" as the "gallon" a product is
bought by. **No migration**, though the roadmap expected one. Checked with
focused tests (20 of 20 deliberate breakages caught), a Playwright browser check
and the full local checks
([evidence](R4H_INVOICE_STOCK_LOCAL_EVIDENCE_20261210.md)). Local evidence only.
Next: R4g, the owner trial, which needs hosted private storage first.

## Supplier invoices R4f: removal after seven years — 2026-12-10

Invoices are now removed after their seven years (decision 0017, 4), built
locally. The 15-minute scheduled job removes each invoice whose kept-until day
(the delivery day seven years on) is over everywhere: the second UTC day after
it, by the database's clock. The whole invoice goes: its pages in private
storage, lines, readings, reading costs, confirmation and the price changes it
recorded. Product costs it changed stay. Each removal is recorded in
`supplier_invoice_removals` with only ids and dates. The database refuses any
other removal: unrecorded, early, or with anything of the invoice left. The job
also finishes deleting pages a failed "remove" left behind. Each run takes up to
20 invoices, oldest first, and failures are retried on the next run. Without
private storage it does nothing, so hosted sites are unchanged. **Migration
0070**, the roadmap's "likely no" schema proving wrong: the old rules refused
any deletion. Checked with focused tests (15 of 15 deliberate breakages caught),
on Wrangler's local runtime with real local D1 and R2, and with the full local
checks ([evidence](R4F_INVOICE_REMOVAL_LOCAL_EVIDENCE_20261210.md)). Local
evidence only. Next: R4h, adding stock from a confirmed invoice.

## Supplier invoices R4e part 2: the OpenAI reader — 2026-12-10

The real invoice reader is built: the owner's OpenAI account and the reviewed
`gpt-5.4-mini` model, one request per reading, nothing kept at OpenAI, the pages
and the café's product names and units only. The most a reading can cost is
worked out before anything is sent and must stay under the $0.10 reserve (at
most $0.059 for 8 photos, $0.077 for an 8-page PDF); a PDF whose pages can't be
counted, or anything that could cost more, isn't sent and costs nothing. What
OpenAI reports is what is recorded. As the owner asked, no screen shows what
reading costs: the owner's spending line and its address are removed, and at
the cap an invoice says "Reading is paused until next month."; developers track
spending
([evidence](R4E_INVOICE_READER_OPENAI_LOCAL_EVIDENCE_20261210.md),
[setup](INVOICE_READING_OPENAI_SETUP.md)). No migration. Checked with a pretend
connection. Then came the owner-authorized **paid test, on this computer only**,
with the owner's key: 4 made-up invoices (one- and two-page photos, one- and
three-page PDFs) in exactly 4 requests. All 30 lines and all 4 totals were
read right, products were matched where named, and the 4 readings cost $0.0143
in all, each under its pre-send maximum. Afterwards the preview went back to
the pretend reader. Hosted sites are untouched, and real supplier invoices are
untested. Next: R4f.

## Supplier invoices R4e part 1: reading on opening, under the cap — 2026-12-10

The first time a manager or the owner opens an invoice with no lines, it is read
and the lines are filled in for a person to check ("Reading the invoice…");
opening it again shows that reading instead of reading again, and **Read lines**
reads afresh. There is no on/off switch (the owner's change to decision 0017):
reading runs wherever a reader is set up, under a **$10 a month** cap per café.
Each reading first holds a $0.10 reserve against the month, in one statement
and again in a database rule, then records what it cost; a failed reading keeps
its reserve. At the cap, reading stops until next month and typing still works.
Part 1 showed the owner the month's spending; part 2 removed it (below)
([evidence](R4E_INVOICE_READING_CAP_LOCAL_EVIDENCE_20261210.md)). Migration
0069. Still only the local fake reader. Local evidence only; next: R4e part 2,
the real reader. Planned: R4h, adding stock from a confirmed invoice.

## Supplier invoices R4d: compare and update costs — 2026-12-10

Before confirming, managers and the owner see each product on an invoice
compared with the café's price (**Price went up**; lower and first prices as
notes) and with the deliveries recorded that day in the café's time zone
(**Billed more than arrived**, or "None recorded that day"). Cases, gallons,
pounds and single items are converted through the stock set-up or the pack;
other units aren't compared. Products not counted in stock skip the delivery
check. Confirming lists every differing price, ticked; the ticked ones are
saved with the confirmation in one step, each with a kept history row, and a
price edited since it was shown is refused. "Billed more than arrived" asks
"Confirm anyway?". Staff see neither the comparison nor the price changes
([evidence](R4D_INVOICE_COSTS_LOCAL_EVIDENCE_20261210.md)). Migration 0068.
Deliveries are still recorded separately. Local evidence only; next: R4e.

## Supplier invoices R4c: lines and confirming — 2026-12-10

Each invoice now has lines (item, quantity, unit, price, line total) and an
invoice total. Managers and the owner fill them in with **Read lines** (only a
local test reader exists, `PANTRACK_INVOICE_READER=fake`; a reading never saves
by itself) or by typing, match each line to one of the café's own products or
mark it **Not stock**, and confirm. Flags: **Different item** (must be sorted
before confirming) and **Doesn't add up** (can be confirmed anyway, which is
recorded). Every save is a kept version; retries and repeated confirms change
nothing; confirmed invoices are kept as confirmed. Staff see the lines and
prices, read-only (the one place Staff see prices). Home shows **Check N
invoices** and the menu a count, for managers and the owner
([evidence](R4C_INVOICE_LINES_LOCAL_EVIDENCE_20261210.md)). Migration 0067.
Local evidence only; next: R4d, comparing with deliveries and updating costs.

## Supplier invoices R4b: add and view — 2026-12-09

Every level adds a supplier invoice (photos, one per page, or one PDF, with the
supplier and delivery day) and sees the café's invoices: an **Invoices** page in
the menu and an **Invoices** tile on the Staff tablet. Managers and the owner
remove an unconfirmed one added by mistake (recorded; its files are deleted).
Photos are re-saved on the device and the server drops any hidden photo details
before storing; files stay in private storage for their café; up to 8 photos or
one 10 MB PDF; a retried upload adds no second invoice. Answers carry no money
fields: prices are only inside the pages
([evidence](R4B_ADD_VIEW_INVOICES_LOCAL_EVIDENCE_20261209.md)). Migration 0066.
Off on hosted sites until the owner authorizes private storage. Local evidence
only; next: R4c lines and confirming with a fake reader.

## Supplier invoices planned (R4) — 2026-12-08

The owner chose how invoices work ([decision 0017](decisions/0017-supplier-invoices.md)):
photos or a file, attached to the supplier's delivery that day; Staff, managers
and the owner add and see them, prices included (the one exception to "Staff
see no prices"), and managers and the owner confirm; kept 7 years; AI reading
under a $10 a month cap, off by default, always confirmed by a person;
confirming updates ticked price changes; four flags (price went up, billed more
than arrived, different item, doesn't add up). Nothing is built yet. Next: R4b,
adding and viewing invoices (migration and private file storage).

## Expiry R3d: "Use first / Throw out" on the Staff tablet — 2026-12-08

Staff see a **Use first / Throw out** box above the tablet's tiles when a dated
delivery is due: **Expired** ones with a **Throw out** button (the amount left
filled in, editable, "Spoiled / expired", with "Who's this?" when names are on),
and **Use first** for those within 2 days. Every level reads the list; no prices
([evidence](R3D_TABLET_EXPIRY_LOCAL_EVIDENCE_20261208.md)). No migration. R3 is
complete. Local evidence only; next: R4 supplier invoices (owner decisions first).

## Expiry R3c: "Use soon" and "Expired" in Alerts — 2026-12-08

Managers and the owner see **Use soon** (from 2 days before) and **Expired**
(from the date) in Home's Alerts for what's left of each dated delivery, worked
out with the oldest stock used first. **Record waste** fills in what's left
(editable) as "Spoiled / expired"; saving clears the delivery in the same save,
so the reminder goes away. Staff are refused the list; recording waste keeps its
permission; no prices ([evidence](R3C_EXPIRY_REMINDERS_LOCAL_EVIDENCE_20261208.md)).
Migration 0064. Local evidence only; next: R3d tablet list.

## Stock alerts R2c: Daily stock summary — 2026-12-08

Owners can opt in under **Settings → Stock summary** after saving the café
time zone, which is preselected from their device. The morning check uses Home's
stock alerts and records each café's outcome once per local date. Migration
`0065` adds consent and receipts. Local review uses fictional cafés and fake
mail. The pilot schedule is empty. A hosted trial requires separate approval
([setup and rollback](R2C_STOCK_SUMMARY.md)).

## Expiry R3b: Keeps for N days and delivery dates — 2026-12-08

Managers and the owner can set **Keeps for N days** on a product (optional).
Receiving such a product saves a use-by date with the delivery: the delivery day
+ N, or the date printed on the package. The two are saved together or not at
all, a retry adds no second date, and typed dates are checked. Staff can't
change the setting or receive deliveries
([evidence](R3B_DELIVERY_DATES_LOCAL_EVIDENCE_20261208.md)). Migration 0063.
Local evidence only; next: R3c reminders in Alerts.

## Expiry dates planned (R3) — 2026-12-08

The owner chose how expiry works ([decision 0016](decisions/0016-expiry-dates.md)):
optional "Keeps for N days" per product, dates from deliveries (or the printed
date typed in), "Use soon" 2 days before and "Expired" on the day with one-tap
waste, for managers and the owner in Alerts and for Staff on the tablet. Next:
R3b, the setting and delivery dates (migration).

## Stock alerts R2b: Alerts list on Home — 2026-12-08

Managers and the owner see an **Alerts** box on Home and a count on Home in the
menu: "We ran out" reports, products that will probably run out before a
delivery could arrive (Urgent) and those that will before the next regular order
(Running low), each with Review or Order. The 5 most pressing show, then "Show
all". Staff are refused; nothing is stored or changed; no prices
([evidence](R2B_ALERTS_LIST_LOCAL_EVIDENCE_20261208.md)). No migration. Local
evidence only; next: R2c email after the domain and an email service.

## Stock alerts planned (R2) — 2026-12-07

The owner chose how alerts start ([decision 0015](decisions/0015-stock-alerts.md)):
inside Pantrack first (the daily email after the domain and an email service),
for "will run out soon" (same rule as the restocking suggestions) and "ran out"
reports, seen by managers and the owner. Next: R2b, the Alerts list.

## Costs C3: cost and profit per menu item — 2026-12-07

Each item on the Recipes page shows, for managers and the owner, what one costs
to make, what it sells for (from Clover when linked, otherwise typed) and the
margin ("Costs $0.87 · sells $4.50 · 81% margin"), with each ingredient's cost
inside ([evidence](COSTS_C3_ITEM_COST_PROFIT_LOCAL_EVIDENCE_20261207.md)).
Migration 0062. This completes the costs steps; next agreed: alerts. Local
evidence only.

## Costs C2: stock value and waste cost — 2026-12-07

Home has a **Stock & waste** box for managers and the owner: what's on the shelf
is worth at what was paid, and what the last 7 days' waste cost. The Waste page
shows the week's waste cost, and each product's panel what its stock is worth.
Products without a cost are counted apart, never guessed
([evidence](COSTS_C2_STOCK_WASTE_VALUE_LOCAL_EVIDENCE_20261207.md)). No
migration. Next: cost and profit per menu item. Local evidence only.

## Costs C1: ingredient cost per unit — 2026-12-07

Each product's panel shows what one unit costs, worked out from its price and
pack ("$24 per case of 4 × 1 gallon" is $6.00 per gallon). When the pack can't
be read, it asks once how much one case holds. Managers and the owner only
([evidence](COSTS_C1_INGREDIENT_COST_LOCAL_EVIDENCE_20261207.md)). No
migration. Next: stock value and waste cost. Local evidence only.

## New order shows what's in stock — 2026-12-07

Each product in New order that's set up for stock now shows its status and how
much is on the shelf. Purchase-order drafts and Weekly drafts stay switched off
on the real sites, so they aren't merged into New order for now; the owner chose
to move on to costs ([evidence](ORDER_SHOWS_STOCK_LOCAL_EVIDENCE_20261207.md)).
No server change. Local evidence only.

## Products and Stock as one page — 2026-12-07

Stock is now the product list: each product shows its supplier, pack and price,
and opens a panel with Count, Receive, How it comes, its buying details with
Edit, and Remove. Add product is two steps, what it is and how you buy it then
how much you have, and step 2 starts from the pack typed in step 1. The
supplier is chosen from the café's suppliers. The separate Products page is
gone with exact stock on ([evidence](PRODUCTS_STOCK_COMBINED_LOCAL_EVIDENCE_20261207.md)).
No migration. Local evidence only.

## Side menu grouped by job — 2026-12-07

The side menu now follows the work: Today has Home, Inventory (Stock, Products,
Recipes, Usage, Count history), Sales and Waste; Buying has New order, What to
buy, Order history, Purchase-order drafts, Weekly drafts and Suppliers. Nothing
"coming soon" shows in the menu, and Payment methods appears only once card
setup works ([evidence](MENU_CLEANUP_LOCAL_EVIDENCE_20261207.md)). No server
change. Local evidence only.

## Sales page cleanup — 2026-12-07

The Sales page now starts with what needs a manager (paused sales, sales that
didn't finish, duplicates and corrections), each saying what happened and what
to do, then recent sales in plain words. Entering sales by hand is behind a
button, and no internal codes are shown
([evidence](SALES_PAGE_CLEANUP_LOCAL_EVIDENCE_20261207.md)). No server change.
Local evidence only; screens for the owner to review.

## Pilot setup guide (P6) — 2026-12-07

A plain checklist for setting up the pilot café: the pilot site and its
settings, the café account and PINs, the tablet, staff names, products, opening
counts and recipes, the café's read-only Clover token and menu links, the first
day, daily checks, and how to pause, disconnect or switch back
([guide](PILOT_SETUP_GUIDE.md)). It says plainly that sales aren't imported at
the pilot café yet. P6 is done once the owner has walked through it on the test
café.

## Switching over to café accounts (S6) — 2026-12-07

One setting, `PANTRACK_CAFE_ACCOUNTS`, now switches Pantrack to one account
per café. When it's on, a café without PINs sets them up at its owner's next
sign-in (new and existing cafés alike) and can't put it off, and invitations
are refused by the server and hidden. Existing members and invitations are kept
untouched, so turning it off switches back. It is on in the development and
pilot settings, taking effect at their next release
([evidence](CAFE_SWITCH_OVER_S6_LOCAL_EVIDENCE_20261207.md)). No migration.
Local evidence only.

## Count flags and undo (S5b) — 2026-12-07

Staff counts saved after "Are you sure?" now appear on the manager's Home under
"Counts to check", with who counted, what was counted and what was expected;
managers keep them ("Looks right") or undo them. Any product's latest count can
be undone from Inventory → Activity: a correcting count puts stock back where it
would be without that count, later deliveries and sales still count, and both
stay in the history. Managers and the owner only
([evidence](COUNT_REVIEW_S5B_LOCAL_EVIDENCE_20261207.md)). Migration 0061.
Local evidence only.

## Staff counting from Stock (S5a) — 2026-12-07

Staff can now count stock without approval, from a Count button on each product
in the Stock list. "Who's this?" is asked once and kept until leaving Stock. A
count more than 25% and more than one everyday unit (a carton, or a bag for
weights and volumes) from what Pantrack expects asks "Are you sure?" before it
saves; managers are not asked. Staff can count and nothing else, and each count
records the device, level and name
([evidence](STAFF_COUNTS_S5A_LOCAL_EVIDENCE_20261207.md)). No migration. The
manager's Home flag and undo come with S5b. Local evidence only.

## Staff tablet screens (S4c) — 2026-12-07

The staff screen is rebuilt for a café tablet: big tiles for Record waste, We
ran out, Count a delivery (while deliveries are on), Recipes and Stock, with the
level and Unlock at the top. When names are on, each task starts with "Who's
this?" (big name buttons and Skip), and that name goes with the task's entries
only. Recipes and Stock have search and no prices
([evidence](STAFF_TABLET_S4C_EVIDENCE_20261207.md)). No migration. Approved
by the owner on the development site (version `2d986f5f`).

## Staff names (S4b) — 2026-12-07

Managers and the owner keep a list of staff names (Settings → Staff names); the
owner can switch names off. Every waste entry, run-out report and delivery
count now records the device, the level and any name sent with it, once, through
the shared route gate; Skip is recorded as skipped. Managers and the owner see
recent entries with who made them; Staff see only the list
([evidence](STAFF_NAMES_S4B_LOCAL_EVIDENCE_20261207.md)). Migration 0060. The
tablet's "Who's this?" buttons come with S4c. Local evidence only.

## No prices for Staff (S4a) — 2026-12-06

Staff never receive prices or costs from the server: the catalog leaves out
each product's price for a Staff session, and reorder suggestions (which carry
price estimates) are Manager and above. `tests/session-levels.mjs` gives the
test café a product with an unmistakable price and checks every answer a Staff
session can get for that price and for any price or cost field
([evidence](STAFF_NO_PRICES_S4A_LOCAL_EVIDENCE_20261206.md)). No migration;
local evidence only.

## Owner PIN reset by email (S3b) — 2026-12-06

"Forgot the Owner PIN?" (on the PIN pad and the Owner PIN form) emails a
one-time link to the café's own account email, at most 3 times an hour per
café. Opening it signs that browser in and lets that sign-in alone choose a new
Owner PIN, once, within 15 minutes; the password can't. Devices open as Owner
go back to Staff ([evidence](CAFE_PIN_RESET_S3B_LOCAL_EVIDENCE_20261206.md)).
Migration 0059 adds one table. Needs the Supabase "Magic Link" email template
from [M2 setup](M2_SETUP.md#supabase-dashboard-configuration). Local evidence
only.

## Café sign-in screens (S3a) — 2026-12-06

The café account now has screens. The café's owner account, signed in with its
password, sets up the café PINs and this browser as a café tablet or own
device; once a café has PINs this step can't be skipped. A PIN pad in the top
bar unlocks Manager or Owner; Lock and the idle lock return to Staff. The
owner's Devices & PINs page lists and disconnects devices, changes PINs and
shows wrong-PIN pauses, which also appear on Home
([evidence](CAFE_SCREENS_S3A_LOCAL_EVIDENCE_20261206.md)). `pnpm access:check`
proves it on the built site at laptop, tablet and phone sizes. The owner
approved the screens on the development site, where they and #96–#102 were
released on 2026-12-05 (version `7f003eee`, migrations 0057–0058, sync off).
Resetting the Owner PIN by email (S3b) is next.

## Repeatable pilot releases — 2026-12-06

The pilot site, `pilot.pantrack.app`, was released by hand from a temporary
folder. It now has a checked-in `pilot` environment in `wrangler.jsonc`:
- Worker `pantrack-pilot` on its custom domain;
- database `pantrack-pilot-db`;
- settings: sync `disabled` and `CLOVER_ENVIRONMENT=production`;
- no schedule.

It also has `pnpm deploy:pilot`
([roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md#what-pantracks-pilot-site-needs)).
By default it is a dry run.
- **Before releasing,** it requires:
  - the commit is on `main`;
  - CI passed on Ubuntu and Windows;
  - the built config targets only the pilot;
  - no unapplied pilot migrations.
- **With `--deploy`,** it uploads a version tagged with the commit, serves it
  at 100% and checks Cloudflare serves it.

`tests/pilot-release.mjs` covers the config and the checks. A dry run against
the pilot passed and changed nothing. No release was made.

## Clover P6a: the pilot café's own Clover token — 2026-12-06

[Decision 0014](decisions/0014-clover-pilot-merchant-token.md), accepted by
the owner, amends decision 0012 for the pilot café until its live Clover app is
approved ([evidence](CLOVER_P6A_PILOT_TOKEN_LOCAL_EVIDENCE_20261206.md)):
- **The token is a pilot-site secret.** The café's read-only Clover token, its
  Pantrack company and its Clover merchant are three secrets on the pilot site.
  Pantrack keeps only a fingerprint of the token.
- **Connect with café's Clover token (owner only).**
  - Pantrack checks the merchant and read access to Orders, Inventory and
    Payments.
  - A wrong merchant or a missing permission is refused, and nothing is saved.
  - A changed or removed token stops reads until the owner clicks **Verify
    again**.
- **Check recent paid orders.** It reads 5 orders, with lines, modifiers,
  payments and how Pantrack would read each. Nothing is recorded.
- **Unchanged:**
  - Clover sign-in;
  - sync stays off;
  - no sales starting point is set.

No migration. Local evidence only; no Clover account was contacted.

## Café PINs (S2b) — 2026-12-04

A café can set a shared Manager PIN (4–8 digits) and an Owner PIN (6–8), kept
only as hashes keyed by a server secret; easy PINs are refused. A PIN raises
one café device to Manager or Owner until the idle lock (5 minutes on a
tablet, 15 on own device); the device can also lock at once. Five wrong tries
in a row pause a device (1, 5, 15, then 60 minutes) and 20 wrong tries an hour
pause PIN entry across the café; both hold when tries arrive at once, and the
owner is told through the security record. Once a café has PINs, a password
sign-in acts at Staff there. Changing a PIN needs Owner level, and the Owner
PIN also the current one ([evidence](CAFE_PINS_S2B_LOCAL_EVIDENCE_20261204.md)).
Migration 0058. No screens yet (S3). Local evidence only.

## Café devices (S2a) — 2026-12-03

A café tablet or someone's own phone or laptop can be set up from a fresh
password sign-in on the café's owner account. It gets its own sign-in that
stays signed in at Staff level for that one café, kept only as a hash, and the
password sign-in ends in the same write. The owner can list and disconnect
devices; a device ends after 30 days unused, when the password changes, or
when its account leaves the café; at most 20 per café
([evidence](CAFE_DEVICES_S2A_LOCAL_EVIDENCE_20261203.md)). Migration 0057 adds
one table. No screens yet (S3). Local evidence only.

## Café account levels (S1) — 2026-12-03

Each session now has a level (Staff, Manager or Owner) that caps the role its
account holds, wherever the server reads one. Until PINs arrive in step S2,
every password session is Owner level, so existing accounts work as before.
Spending limits and over-limit approvals now need Owner level at the route and
in the service ([evidence](CAFE_LEVELS_S1_LOCAL_EVIDENCE_20261203.md)).
`tests/session-levels.mjs` lists all 49 API routes and calls every café route
at each level. Local evidence only; no migration.

## Removing products — 2026-12-02

Owners and managers can remove a product, or all sample products at once, from
Product catalog. A removed product is hidden, not erased: it leaves ordering,
stock, waste, run-out, supplier and suggestion lists, past records keep it,
and Removed products can restore it. A product a current recipe or option set
uses cannot be removed
([evidence](PRODUCT_REMOVAL_LOCAL_EVIDENCE_20261202.md)). `pnpm
products:check` proves it on the built site. Local evidence only; no
migration. This finishes the small fixes; café account step S1 is next.

## Page addresses — 2026-11-30

Each workspace page has its own address, such as `/inventory/recipes`.
Refresh keeps the page, and back and forward work without losing unfinished
entries ([evidence](PAGE_ADDRESSES_LOCAL_EVIDENCE_20261130.md)). `pnpm
addresses:check` proves it on the built site. Employee pages wait for step S4.
Local evidence only; no migration.

## Browser protections — 2026-11-30

Every page, API answer and file now carries browser security headers: only
Pantrack's own scripts run, other sites can't show Pantrack inside theirs,
and HTTPS is required
([evidence](SECURITY_HEADERS_LOCAL_EVIDENCE_20261130.md)). `pnpm
headers:check` proves it on the built site in a real browser. Local evidence
only; no migration.

## Everyday use needs a week of records — 2026-11-29

In the 2026-11-28 product review, one latte sold minutes earlier showed as 21
lb of espresso a day. **Usage & accuracy** now gives a daily figure only after
7 days of recorded use, or counts covering 7 days
([evidence](EVERYDAY_USE_MINIMUM_LOCAL_EVIDENCE_20261129.md)). Suggested
levels were not affected. Local evidence only; no migration.

## Café account and PINs: accepted — 2026-11-29

[Decision 0013](decisions/0013-cafe-account-and-pins.md): one account per
café, with Staff, Manager and Owner levels opened by PIN. The owner accepted
it. Nothing is built yet ([roadmap](CAFE_ACCOUNT_ROADMAP.md)); the review's
small fixes come first.

## New look, step 1 of 4: Mercury style and menu — 2026-11-23

The owner reviewed a design preview based on research of comparable apps on
Mobbin and chose the Mercury-style look. Four official changes follow, one at
a time:
1. look, font and menu;
2. home page and stock list;
3. shorter wording;
4. one Suppliers page.

[Step 1](UI_MERCURY_LOOK_LOCAL_EVIDENCE_20261123.md) adds:
- the Mercury-style look;
- Inter, hosted inside Pantrack;
- a grouped side menu that stays in view;
- a tab bar and bottom-sheet dialogs on phones;
- a waste-row padding fix.

There is no API, schema or permission change. Local evidence only.

[Step 2](UI_HOME_STOCK_LIST_LOCAL_EVIDENCE_20261123.md) adds:
- a home page (key figures, to-do list, Clover card, recent orders);
- a stock list with status badges, filter chips with counts and phone rows.

"Running low" uses an interim rule, under 30% of the saved level, until R2
alerts are decided.

[Step 3](UI_SHORTER_WORDING_LOCAL_EVIDENCE_20261123.md) shortens wording
across 22 workspace screens:
- the lines under page titles are removed;
- the stock-setup and recipe help is one line each;
- longer explanations sit behind closed "Why?" and "Details" links.

[Step 4](UI_SUPPLIERS_PAGE_LOCAL_EVIDENCE_20261123.md) adds one "Suppliers"
menu item:
- the versioned supplier list, redesigned as a list with a card and Details,
  Products and History tabs;
- the automation pages, still coming soon, below it.

The older supplier list is kept where the newer list is off. Moving its data
is a separate decision.

## Clover busy seconds: paging fix — 2026-11-28

**Sandbox re-run.** With the owner's go-ahead, `0d794b2` (P5 fixes #89 to
#91) was released to the development site, and the busy-period test was
repeated with sync on.
- The budget fix worked: there were no Cloudflare limit errors.
- After 52 more sales, the sync stopped with "Clover returned an invalid
  orders page". Nothing was counted twice.
- Sync was turned off at 00:21 UTC (version `a34b0d1c`).

**Cause and fix** ([evidence](CLOVER_SAME_SECOND_PAGING_EVIDENCE_20261128.md)):
- Clover gives order times to the second.
- With an order-ID filter, Clover ignores the time filters.
- The sync now pages through a busy second with Clover's offset instead, and
  checks each page against the last order read.

There is no migration.

**Second re-test: passed.** With the owner's go-ahead, `c21a536` was released
to the development site (version `2c560b43`) and sync was on from 04:54 to
05:51 UTC. All 112 waiting sandbox sales were received in six checks, each
once, with no error
([record](CLOVER_P5_SANDBOX_SESSION_20261126.md#busy-period-re-tests--2026-11-28)).
Sync is off (version `dc8e0297`). A crowded second, and stock use in a burst,
are still shown by local tests only.

## Clover P5: sandbox session record — 2026-11-27

The [P5 session record](CLOVER_P5_SANDBOX_SESSION_20261126.md) covers the
2026-11-25/26 session on the development site with a Clover sandbox test
merchant.
- **Passed:** custom amount, linking and replay, two of an item, Not tracked
  items and options, tip, an item voided before payment, a reopened order,
  app removal and reconnecting.
- **Fixed:** three findings, in PRs #89 to #91.
- **Not testable in the sandbox web dashboard:** voided payment, exchange,
  sizes and items sold by weight.
- **Busy-period test:** repeated on 2026-11-28 and passed, above.
- **Next:** the P6 setup guide.

## Clover name lookups wait for a sales check — 2026-11-27

**The P5 finding.** In the P5 sandbox session, **Sort them out** showed item
codes instead of names, because the lookup ran while the 10-minute check was
reading Clover and gave up at once.

**The fix** ([evidence](CLOVER_NAME_LOOKUP_WAIT_LOCAL_EVIDENCE_20261127.md)):
- a name lookup now waits up to 20 seconds for the check to finish;
- sales checks still don't wait;
- if names still can't be fetched, a **Try again** button is shown.

There is no migration.

## Clover refunds that include a tip — 2026-11-26

**The P5 finding.** In the P5 sandbox session, a full refund of a $5 latte
with a $1 tip was paused as "Refund details don't add up": Clover's refund
amount (600) includes the tip, while the order total (500) doesn't.

**The fix** ([evidence](CLOVER_REFUND_TIP_LOCAL_EVIDENCE_20261126.md)): each
refund's tip is taken out before it is compared with the order total. A
refund of only the tip leaves the order as sold. Refunds that still don't add
up stay paused for review. There is no migration.

## Clover sync within Cloudflare's per-run limits — 2026-11-26

**The P5 finding.** In the P5 sandbox session, 105 orders in two minutes
stalled the sync on the development site with "Too many subrequests". A sync
re-read the last hour and fetched every order's details, and Cloudflare's free
plan allows 50 outside requests per run.

**The fix** ([evidence](CLOVER_SYNC_BUDGET_LOCAL_EVIDENCE_20261126.md)):
- each run has a budget of 40 Clover requests and 20 new sales;
- already-received orders older than 10 minutes aren't fetched again;
- when the budget runs out, the checkpoint moves to the first order not yet
  handled, and the next run carries on;
- the 10-minute check and Clover notices share one budget per run.

Locally, 105 orders caught up in 6 runs, each within limits, with every sale
taken once. There is no migration. Repeating the busy-day test on the
development site needs a release and the owner's go-ahead.

## Clover P4: Clover access removed — 2026-11-25

Step P4 of the [Clover pilot roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md)
([evidence](CLOVER_P4_ACCESS_REMOVED_LOCAL_EVIDENCE_20261125.md)):
- **Removal in Clover.** An authenticated Clover Apps `DELETE` notice for this
  app deletes the café's tokens and records `app_removed`, even while sync is
  off.
- **Refused access.** A token Clover refuses records `access_refused`. The
  tokens are kept, and a later working request clears it.
- **Either way:**
  - automatic checks and order notices stop syncing that café;
  - links, marks, the checkpoint and history are kept;
  - the owner sees "Clover access removed — reconnect" on Sales, Home and
    Setup.
- **Clearing it.** Reconnecting the same Clover account, or disconnecting,
  clears the notice. A different account is still refused.
- **Migration 0056** adds `clover_access_removals`.

Clover's documentation doesn't say which notice type a removal sends; P5
records it. Local evidence only.

## Clover P3: automatic check every 10 minutes — 2026-11-25

Step P3 of the [Clover pilot roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md)
([evidence](CLOVER_P3_SCHEDULED_SYNC_LOCAL_EVIDENCE_20261125.md)):
- **The Worker.** It now has its own entry (`src/worker.ts`). The entry passes
  requests to vinext and adds a 10-minute Cloudflare trigger
  (`*/10 * * * *` in `wrangler.jsonc`).
- **Each run:**
  - syncs every connected café with sales sync on, furthest behind first;
  - catches up a long gap in up to 6 passes;
  - skips a café that is already syncing;
  - keeps one café's error from stopping the others.
- **Sync off.** While `PANTRACK_CLOVER_SYNC_ENABLED` is off, as on every
  hosted site today, it does nothing.
- **Going live.** The trigger runs on a hosted site only after a release
  there, with the owner's go-ahead.

There is no migration, and no API or permission change. Local evidence only.

## Clover P2: Not tracked items and options — 2026-11-25

Step P2 of the [Clover pilot roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md)
([evidence](CLOVER_P2_NOT_TRACKED_LOCAL_EVIDENCE_20261125.md)):
- **Marking.** Owners and managers mark a Clover item or option **Not
  tracked**, or undo it, from the Sales banner. Who and when are logged.
- **What it does.** Marked lines take nothing; the rest of the sale still
  comes off stock. A sale that is entirely Not tracked completes with nothing
  taken.
- **Unchanged.** New, unmarked items still pause sales, and linking a recipe
  wins over a mark.
- **Migration 0055** adds `clover_not_tracked` and its change log. The new
  route `/api/clover/not-tracked` needs owner or manager.

Local evidence only; no Clover account was contacted.

## Clover P1: one unusual order can't stop syncing — 2026-11-25

Step P1 of the [Clover pilot roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md)
([evidence](CLOVER_P1_UNREADABLE_ORDERS_LOCAL_EVIDENCE_20261125.md)):
- **What gets paused.** A Clover order Pantrack can't read safely is received
  as its own paused sale, with no lines and a plain reason: custom amount,
  sold by weight, very large order, refund mismatch, or unreadable details.
- **Syncing moves on.** The checkpoint advances past it.
- **Review.** Trying again keeps it paused; Dismiss records the review. A
  later change in Clover is read as a new revision and applied once.
- **The Sales review list** shows the reason in plain words.

There is no migration, and no API or permission change. Local evidence only;
no Clover account was contacted.

## Unlinked Clover items banner — 2026-11-23

The first idea from the approved Mobbin shortlist
([evidence](CLOVER_UNLINKED_BANNER_LOCAL_EVIDENCE_20261123.md)). For owners:
- the Sales page shows a Clover pill ("Clover · checked 4 min ago") with
  **Sync now**;
- a banner lists Clover items and options that paused sales are waiting on,
  and each can be linked to a recipe on the spot;
- a note says how many paused sales are ready to try again;
- Home gets a matching To-do item.

`GET /api/clover` (owners only) adds an `unlinked` summary. It re-checks the
latest 200 paused Clover sales with the same lookup rules as sales
processing. There is no schema or permission change. **Not tracked** follows
with Clover pilot step P2. Local evidence only; no Clover account was
contacted.

## Clover at the pilot café: decision and plan — 2026-11-22

The owner asked to connect Clover at the pilot café.
[Decision 0012](decisions/0012-clover-pilot-connection.md) records the owner's
choices:
- the pilot runs on `pilot.pantrack.app`, which the owner reports is online
  and this repository does not yet record;
- the Clover developer account is registered as an individual;
- Clover items and options can be marked **Not tracked**;
- Pantrack checks Clover automatically every 10 minutes.

A code review found gaps for real use:
- one unusual order (a custom amount, an item sold by weight, 100 or more
  lines, or inconsistent refund details) stops all syncing at the same
  checkpoint;
- anything not linked to a recipe pauses the whole sale;
- there is no automatic check;
- removing the app in Clover is not shown clearly.

The [roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md) orders P1 to P7: the local
fixes, then a sandbox session for real-café cases, then the owner's setup
checklist and go-live. Each outside step needs the owner's go-ahead. Clover
sync remains off on every hosted site; nothing was contacted.

## Stock levels, alerts, expiry and invoices: plan — 2026-11-20

The owner proposed four ideas, and the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md) orders them as:
- R1, reliable stock levels;
- R2, low-stock and run-out alerts;
- R3, expiry reminders;
- R4, supplier invoices.

[Decision 0011](decisions/0011-reliable-stock-levels.md) records the owner's
R1 choices:
- Pantrack suggests each product's level and an owner or manager approves it;
- Balanced caution by default, with levels worked out from measured use and
  each supplier's delivery rhythm;
- anyone can report "We just ran out".

Planning only; no code or schema change.

R1b, [usage and accuracy](R1B_USAGE_ACCURACY_LOCAL_EVIDENCE_20261120.md),
adds a read-only Inventory → Usage & accuracy section. For each product it
shows:
- real daily use measured from count to count;
- how much more or less was used than recorded (sales, waste, manual use);
- how far recent counts were from Pantrack's estimate;
- whether there is enough history for suggestions.

Late sales are placed in the period when they happened. No schema change.
Local evidence only.

R1c, [run-out reports](R1C_RUN_OUT_REPORTS_LOCAL_EVIDENCE_20261120.md), adds
a "We ran out" button for every role, next to "Record waste". A report never
changes stock. Owners and managers see open reports on the stock list, and
can confirm one as a zero count (saved in the same batch) or dismiss it.
Migration `0053` adds report and outcome tables. A new narrow `reportRunOut`
permission lets employees report without counting stock. Local evidence only.

R1d, [delivery schedule per supplier](R1D_DELIVERY_RHYTHM_LOCAL_EVIDENCE_20261120.md),
adds an optional "order every N days" (1–60) and "delivery takes N days"
(0–60) to each purchasing supplier profile. They are saved as a new profile
version by owners and managers. No schema change. Local evidence only.

R1e part 1, [suggested levels](R1E_SUGGESTED_LEVELS_LOCAL_EVIDENCE_20261121.md),
shows a suggested level for each product on Usage & accuracy. The level is
measured daily use × (delivery days + days between orders), plus Balanced
spare sized by daily variation. A recent run-out adds a step of caution. Each
suggestion comes with a plain explanation. Owners and managers choose **Use
this level**, which saves a restocking-settings version with the level and
the measured daily use. Seen-number and repeat checks apply. No schema change.
Part 2 adds the caution choice and Ignore. Local evidence only.

R1e part 2, [caution choice and Ignore](R1E2_CAUTION_IGNORE_LOCAL_EVIDENCE_20261121.md),
adds a café-wide Lean / Balanced / Cautious choice (Balanced by default) and a
per-product override, chosen by owners and managers. It also adds **Ignore**,
which hides a suggestion until its numbers change. Migration `0054` adds the
caution and ignore tables. R1e is complete; R1f, the owner's café trial, is
next. Local evidence only.

## New order page grouped by supplier — 2026-11-19

At the owner's request, the
[order page](ORDER_SUPPLIER_GROUPS_LOCAL_EVIDENCE_20261119.md) now lists products
in one collapsible list per supplier (A–Z). Each heading shows its product
count, what is in the order, the subtotal and progress toward a known supplier
minimum. Lists start closed when there are more than 20 products and are
remembered per company in the browser. Search opens matching suppliers.
Category filters come from the products themselves, and an "In my order"
filter shows only chosen products. Rows are more compact. No API, schema or
authorization change. Local evidence only.

## Development release of `ac8de80` — 2026-11-17

At the owner's request and authorization, `ac8de80` is live on
`pantrack-dev` ([release record](C2_DEV_RELEASE_20261117.md)):
- the hosted database moved from migration `0023` to `0052`, after a
  backup/restore rehearsal;
- the cutover backup was byte-identical to the rehearsed one;
- all 452 original records were preserved;
- the schema is identical to a fresh build;
- maintenance lasted about 1.5 minutes.

Clover sync, purchasing, schedules and photo suggestions remain off. The
owner's sign-in review and fictional hosted walkthroughs are pending. This
supersedes the deferred October 24 packet.

## Photo waste suggestions: decision and plan — 2026-11-16

The owner asked to record waste from a photo plus a short note, with an AI
suggesting the entry and a person confirming or correcting it.
[Decision 0010](decisions/0010-photo-waste-suggestions.md) records the choices:
- photos from the start, not kept;
- everyone who records waste can use it;
- a $10 monthly cap, off by default;
- the owner's existing OpenAI API account (the one used for cart
  preparation), with a `gpt-5.4-mini` model called from the server and a fake
  reader until the owner authorizes paid runs.

The [W4 plan](WASTE_AND_MARGIN_ROADMAP.md#w4--photo-waste-suggestions) splits
the work into steps W4a–W4f. W4b,
[the server step with a fake reader](W4B_PHOTO_WASTE_SUGGESTIONS_LOCAL_EVIDENCE_20261116.md),
adds migration `0051` and an endpoint that turns a photo and note into checked
suggestions without recording waste or storing the photo. W4c,
[the Waste page screens](W4C_PHOTO_WASTE_SCREENS_LOCAL_EVIDENCE_20261116.md),
adds "Record waste from a photo": the photo is resized in the browser,
suggestions open the normal forms for checking, and each records whether it
was saved as suggested, changed, or not used. W4d,
[the owner switch and monthly cap](W4D_PHOTO_WASTE_SWITCH_AND_CAP_LOCAL_EVIDENCE_20261116.md),
adds migration `0052`: suggestions are off until the owner turns them on, and
each company's requests are capped at $10 a month on the server, safe under
simultaneous requests. W4e's first part,
[the OpenAI reader](W4E_PHOTO_WASTE_OPENAI_READER_LOCAL_EVIDENCE_20261116.md),
confirms that `gpt-5.4-mini-2026-03-17` reads images at the cart's reviewed
prices. It sends one bounded request (worst case $0.028, under the $0.05
reserve) with `store: false`, and it is used only with an explicit server
setting and the owner's key. Local evidence only; no paid or external
service was called. The paid check waits for the owner's key
([setup](PHOTO_WASTE_OPENAI_SETUP.md)) and authorization.

## Sign-in screens — 2026-11-18

After reviewing a local preview, the owner approved new
[sign-in screens](SIGNIN_SCREENS_LOCAL_EVIDENCE_20261118.md). The signed-out
home page now shows the sign-in form directly beside a short café-focused
description. It has Sign in / Create account tabs, a show-password button, a
live password checklist, clear error and success boxes, and a "Check your
email" screen. Confirm, sign-out and invitation pages use the same frame. Only
the screens changed: sign-in requests, password rules and authorization are
unchanged. Local evidence only, with sign-in requests faked in browser checks.

## Easier units for stock and recipes — 2026-11-16

After trying a local preview, the owner approved five changes to how amounts
are entered and shown ([record](EASIER_UNITS_LOCAL_EVIDENCE_20261116.md)):
- product setup as one sentence ("comes in a carton that holds 64 fl oz") with
  name-based starting guesses;
- a café-wide everyday-units setting (US or metric), adding migration `0050`;
- recipe rows that default to the product's unit and show "about 6 per
  carton";
- counts of full containers plus how full the open one is (¼, ½, ¾ or exact);
- pumps and scoops as a product's own measure.

Stored amounts and past records are unchanged. Local evidence only.

## Recipe option sets: decision and limits — 2026-11-14

[Decision 0009](decisions/0009-recipe-option-sets.md) records the owner's recipe
direction: fixed ingredients per item, shared option sets (milk, syrups, ice)
with per-item overrides and item-only modifiers, generated as ordinary versioned
modifiers. Step 1, [recipe option limits](RECIPE_OPTION_LIMITS_LOCAL_EVIDENCE_20261114.md),
raises the per-item limit from 16 to 64 modifiers, keeps the republish check
within D1's bound-parameter limit, and allows options with no stock change.
Local evidence only; no schema change. Step 2a,
[stored option sets](RECIPE_OPTION_SETS_LOCAL_EVIDENCE_20261114.md), adds
migration `0046` (sets, revisions, item attachments), owner/manager API actions
that republish attached items through the existing atomic recipe publisher, and
a recipe-builder safeguard that keeps option-set choices. Step 2b,
[option-set screens](RECIPE_OPTION_SCREENS_LOCAL_EVIDENCE_20261115.md), adds the
Option sets view, per-item attachment with amount changes and "Update now",
item wording, and no-change item-only modifiers. A follow-up,
[option-set removal](RECIPE_OPTION_SET_REMOVAL_LOCAL_EVIDENCE_20261115.md),
adds migration `0047` and Remove option set, which hides a set, keeps its
history and takes its choices off every item. Step 3,
[more of the picked choice](RECIPE_CHOICE_EXTRAS_LOCAL_EVIDENCE_20261116.md),
adds migration `0048`: an optional add-on such as light ice can add a whole
percentage of whichever option the customer picked in the item's pick-one set,
applied by sales consumption. Step 4,
[Clover linking per choice](RECIPE_OPTION_CLOVER_LINKS_LOCAL_EVIDENCE_20261116.md),
adds migration `0049` and owner-only links from a Clover modifier to a set
choice, resolved for every item carrying the set when its sales arrive. Local
evidence only; no Clover account was contacted.

## Workspace header, navigation and wording — 2026-11-14

At the owner's request after a local prototype review, the
[workspace header and navigation change](UI_SHELL_NAVIGATION_LOCAL_EVIDENCE_20261114.md)
replaces the company bar with a company menu in the header, keeps section
choices only in the side menu (no page tabs), renames the order page "Create a
new order", uses "supplier" wording with plain-language notices, and marks
unfinished supplier sections "Coming soon". Local evidence only; no API, schema
or authorization change. The
[Setup & register and guided product setup change](UI_SETUP_GUIDED_STOCK_LOCAL_EVIDENCE_20261114.md)
puts café steps first with technical connections tucked away, adds a guided
walkthrough for products without stock on both stock screens, and shows stock
in purchase packs first. [Sales as its own section](UI_SALES_SECTION_LOCAL_EVIDENCE_20261114.md)
moves sales recording and history out of Recipes into a new Sales menu section
(with "Insights" marked coming soon), reusing the existing sales flows. Recipe
option sets follow as separate changes.

## C3 first real supplier: Amazon Business — 2026-11-13

By [decision 0007](decisions/0007-amazon-business-first-supplier.md), the first
real supplier target is Amazon Business through its official API (Product
Search, Cart, and Ordering with a no-order trial mode). Baldor's rechecked terms
still prohibit automated access, and Amazon's website terms prohibit robots and
similar tools, so no AI browser runs on either site. Baldor is deferred. The
[Amazon Business preparation](C3_AMAZON_BUSINESS_PREPARATION.md) records the
owner's account and developer-registration checklist. The owner has created the
Amazon Business account and registered in the Solution Provider Portal; identity
verification is paused until a registered business exists. The
[Amazon Business cart preparation](C4_AMAZON_BUSINESS_FAKE_CART_LOCAL_EVIDENCE.md)
passed locally against a fake (local evidence only); Amazon's static sandbox is
next. Who places the order stays open; order submission remains disabled until
its own gate. By
[decision 0008](decisions/0008-ai-browser-only-with-supplier-permission.md)
(2026-11-14), the AI browser runs only on suppliers that give written
permission; the owner sends the
[permission request](C3_SUPPLIER_PERMISSION_REQUEST.md). The agent created or
used no account and contacted no supplier. C3 remains open.

## A8 repeatable local browser check — 2026-11-10

The [A8 browser command](M7_A8_BROWSER_CHECK_20261110.md) promotes the captured
manager walkthrough into `pnpm a8:check:browser`. Each run owns a fresh fictional
app/database and retains recovery, source-change, access, layout and cleanup
evidence. Two fresh browser runs and all six frozen-source local commands passed:
162 executed suites, twelve existing Windows skips and all 46 migrations.
Existing local settings/database bytes stayed unchanged across both browser runs.
The original head passed Windows/Linux CI. On November 11 the owner requested
integration after the recorded G14/paid-run outcome. The branch now includes
main's G15 binding and later-SKU rule; require fresh combined checks before
merging. Prepare and freeze the resulting merged source before any later G15
invocation. No gate, paid or hosted action follows from this merge request.
Hosted A8/M7 acceptance remains open.

## C4 document stack and current rehearsal position — 2026-11-10

The [document-stack integration](C4_PR_STACK_INTEGRATION_20261108.md) merged all
seven PRs (28/29/30/32/34/35/36) into main in dependency order, ending at stack
merge `d0cd3d8`. The merged G8 paid-run record, availability-evidence rule, G9
outcome and G10 binding are preserved. No textual conflicts were found. Every
refreshed head passed Windows/Linux CI, and the combined six-command local run
passed: 155 executed suites, twelve existing Windows skips and all 46 migrations.
The final stack tree exactly matches the tested tip. No open PR remained after
the merge audit. Final-main push CI is verified separately from those head checks.

The [latest gate record](C4_FULL_OFFLINE_GATE_RUN_20261105.md) supersedes the
historical G8-only merge holds below. G9 and G10 both stopped at step 15 with all
final audits passing. Diagnosis traced the stall to a rare Chrome tab freeze, and
the browser worker now moves once per job to a fresh tab, never resubmitting an
addition. [G11](C4_PACK_LABEL_EVIDENCE_20261109.md) then passed all 21 steps and
every final audit. The paid matrix that followed was held at its first case: the
model's verifier called the verbatim `sleeve of 50` label incomplete. Extraction
and the verifier now share a pack-label rule. [G12](C4_VERIFIER_REHEARSAL_20261109.md)
also passed everything, and its paid matrix was held at its first case when the
verifier called a present `unitLabel` a missing "pack label". A separately
authorized recorded-verifier rehearsal then passed, and
[G13](C4_DUPLICATE_INDEX_20261110.md) passed everything. Its paid matrix passed five
cases and was held at rows/ambiguous, when the verifier left two same-SKU indices
unchecked. Extraction and the verifier now share an index rule, each extraction is
kept privately, the rehearsal replays every review case in both layouts, and an
owner billing settlement can replace completed reservations' amounts. The ledger
was settled to recorded usage. The next rehearsal read all 11 real pairs correctly,
but 2 of 24 grouped checks returned false on correct extractions. So the rule's
scope wording is clarified, and the rehearsal measured 48 of 48 complete.
[G14](C4_DUPLICATE_INDEX_20261110.md#g14-outcome) then passed everything, and its
[paid matrix](C4_DUPLICATE_INDEX_20261110.md#fourth-paid-matrix) passed 11 of 12. It
held compact/ambiguous when the verifier called two correct indices incomplete
because of a later product with another SKU. By owner decision, the verifier now
states that other SKUs before, between or after the requested entries never make
them incomplete. The paid run's 12 profiles and the lock G14 reclaimed are
owner-accepted. The measuring rehearsal returned 48 of 48 complete again, and
[G15](C4_DUPLICATE_INDEX_20261110.md#g15-outcome) passed everything. Its
[paid matrix](C4_DUPLICATE_INDEX_20261110.md#fifth-paid-matrix-expired-key) stopped at
the first request, because the provider refused the expired API key (HTTP 401).
After the key was replaced, a rehearsal returned 48 of 48 complete, and
[G16](C4_DUPLICATE_INDEX_20261110.md#g16-outcome) passed everything. Its
[paid matrix](C4_DUPLICATE_INDEX_20261110.md#sixth-paid-matrix) passed rows/normal,
then held rows/malicious at its baseline cart: extraction joined the existing row's
SKU and pack label into both fields. By owner decision, cart extraction and its
verifier now keep the two texts separate, and the rehearsal replays every baseline
cart. After a settlement, that rehearsal read all 23 pairs correctly, with 46 of 48
checks complete, and [G17](C4_DUPLICATE_INDEX_20261110.md#g17-outcome) passed
everything. Its [paid matrix](C4_DUPLICATE_INDEX_20261110.md#seventh-paid-matrix)
**passed all 12 cases** against the fictional storefront, with
`acceptanceComplete` true. That is local real-model evidence only. A
[settlement](C4_DUPLICATE_INDEX_20261110.md#fifth-settlement-billing-comparison)
compared it with the owner's bill; manual timing and supplier compatibility remain
pending. The gate
freeze has ended. No gate or paid action is authorized by a
merge.
Migration `0045` is the stack's only new migration; hosted application remains
separate. C4/C5/M8 remain open and replacement roles remain undecided.

## Latest local C4 fresh prepared-file checks — 2026-11-02

[Check prepared file now](C4_PREPARED_FILE_CHECK_LOCAL_EVIDENCE.md) explicitly
verifies an unfinished save's exact original file and retains its result. Current
company owners/managers may inspect another actor's prepared file without gaining
continuation authority. Stable requests recover lost replies and stop/retry;
read inputs survive refusal, and a matching check cannot issue a copy. Refresh
still reads stored evidence only. A concurrent publication keeps prepared-check
diagnostics out of issued-file health.

Focused native/API, client, migration, type/schema and signed-in desktop/phone/
keyboard checks pass, as do all six frozen-source commands: 155 executed suites,
twelve existing Windows skips, all 46 migrations, build and HTTP smoke. Final-head
Windows/Linux CI remains an integration requirement. New local migration `0045`
adds an admitted, tokenless check-event protocol to the existing
observation guard; it changes no table or column and preserves existing save rules.
No old migration, business record, save lease or file is changed by a check.
No hosted database, gate, paid run, deployment or main merge ran. Keep the G8
freeze and schema merge queue. C4/C5/M8 remain open and replacement roles undecided.

## Latest local C4 prepared-file evidence review — 2026-11-01

The [prepared-file evidence panel](C4_PREPARED_FILE_EVIDENCE_LOCAL_EVIDENCE.md)
shows whether an unissued save has a durable preparation record, its original
expected file/source details and its latest stored storage outcome/time. It
distinguishes uncertain writes from missing/mismatched/unknown reads and never
turns a stored match into an issued copy or a claim about current file health.
Current company owners/managers can review it; continuing another person's save
remains forbidden. Refresh reads stored evidence without scanning or changing files.
Native/API/client, type, screen-rule and signed-in desktop/phone browser checks
pass, as do all six frozen-source commands: 153 executed suites, twelve existing
Windows skips, all 45 existing migrations, build and local HTTP smoke. Final-head
Windows/Linux CI remains required before integration. No schema, migration,
dependency, hosted change or data mutation is introduced by review.
C4/C5/M8 stay open, purchasing disabled and G8's protected
merge window preserved. Fresh prepared-object verification is now implemented
in the subsequent slice above; formal replacement roles remain undecided.

## Latest local C4 original-request save continuation — 2026-11-01

The [server-assisted continuation](C4_DOCUMENT_SAVE_CONTINUATION_LOCAL_EVIDENCE.md)
lets the person who originally started an unissued document save retrieve its
exact request from review, even when the browser recovery record is gone. It
keeps the original operation/document identity, reuses the fenced save engine,
refuses other actors and changed sources, and preserves stop/retry/reload safety.
Prepared files are only checked; an unprepared expired save can generate once
only under the original source and current authorization. Native/API/client and
signed-in browser checks pass. All six frozen-source pipeline commands passed,
including one complete test invocation: 153 executed suites, twelve existing
Windows skips and all 45 migrations. The previous local worker failures did not
recur; no cause or repair is inferred. Subsequent
[Windows/Linux CI](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/41286002256)
passed the complete workflows for `06ccd49`. The evidence-panel slice above has
its own current verification.
No new schema, migration, dependency or hosted setup is added. Only existing
archive state and a permitted original object may change; business rows stay intact.

The draft stack includes main `5ffc088`. The other contributor's G7 gate passed
all steps/audits and its first paid attempt stopped before any provider request;
[G8 rebinding](C4_FULL_OFFLINE_GATE_RUN_20261031.md) is now merged. Check its
operator status before main merges and preserve the preparation-to-paid-run
freeze. No gate, paid or hosted action ran here. C4/C5/M8 remain open, purchasing
disabled, and formal replacement roles still undecided.

## Latest local C4 explicit issued-file checks — 2026-11-01

The [issued-file check](C4_ISSUED_FILE_CHECK_LOCAL_EVIDENCE.md) adds an explicit
Check file now action for owners/managers reviewing a saved PDF/Excel copy.
It verifies the exact old file, appends an audit result and safely retrieves the
same result after an interrupted reply. New checks have distinct identities;
Refresh still reads recorded history. It cannot create, replace or publish a file.
No new schema, migration, dependency or hosted configuration is added. Native
API/client and signed-in browser checks pass. Typecheck, build, migration/schema,
isolated apply and HTTP checks pass; all 151 executable suites passed across
recorded runs, with twelve Windows skips. Two full test invocations stopped in
existing worker suites (one confirmed Windows file-permission error); both passed
standalone. The handoff retains the failures. Subsequent
[Windows/Linux CI](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/41278683678)
passed the complete workflows for `5a14d80`; that does not explain or repair the
earlier local failures. The new continuation slice above has its own verification.

The original file-check verification included main `6b21274` and preserves its screen
lifecycle fixes. G6's functional steps passed but its preservation audit failed;
[G7 rebinding](C4_FULL_OFFLINE_GATE_RUN_20261027.md#rebinding-for-g7) is merged.
The latest G8 position above supersedes that original merge boundary. No gate,
paid run or hosted action was started by this document slice. Server-assisted
original-actor continuation is now implemented above. Formal replacement roles
remain undecided. C4/C5/M8 stay open and purchasing disabled.

## Latest C4 document recovery policy — 2026-11-01

The [recovery policy and implementation handoff](C4_DOCUMENT_RECOVERY_POLICY_20261101.md)
now distinguish existing same-request continuation from fresh verification and
future linked replacements. Original records/bytes remain immutable, uncertainty
stays visible and replacements need a new identity with retained lineage. Formal
replacement authority is proposed as owner-only; the owner/manager role choice
is pending and is not recorded as an accepted decision.

This is documentation only, built on review PR #29. Its separate GitHub checks
passed for `1937c12`; that proves the local review implementation, not the future
policy actions. No schema, migration, app behavior or hosted changes occur here.
The subsequent [issued-file implementation](C4_ISSUED_FILE_CHECK_LOCAL_EVIDENCE.md)
uses existing owner/manager read authority, durable check identity and safe replay.
It does not depend on the future replacement-role choice. Deferred hosted release
and the open C4/C5/M8 gates remain in place; see the newer G7 position above.

## Latest local C4 saved-document review — 2026-11-01

The [read-only review screen](C4_DOCUMENT_ARCHIVE_REVIEW_LOCAL_EVIDENCE.md) now
lists saves needing attention and their retained checks for current company
owners/managers. It distinguishes active/unconfirmed saves, holds and recorded
missing, mismatched or unavailable file checks. List/detail paging, safe reasons,
access refusal and request cancellation pass native-resource and signed-in local
browser checks. Review changes no application/archive records and makes no R2
calls; refresh reads recorded evidence rather than scanning files again.
All six local pipeline checks passed with 146 executed suites, twelve existing
Windows skips and all 45 existing migrations. Desktop/390px/keyboard checks and
the draft/history empty state passed in the signed-in local app.

No migration, schema, dependency or hosted binding is added. The feature uses
the existing archive preview gate and remains local. This branch builds on
documentation PR #28 and stays out of main while G6 operator status is unknown.
The subsequent [recovery policy](C4_DOCUMENT_RECOVERY_POLICY_20261101.md) now
defines the next issued-file check slice and future replacement constraints.
Administrative repair/deletion and hosted acceptance remain separate. C4/C5/M8
stay open and purchasing disabled.

## Reconciled local position — 2026-10-28

The [status reconciliation](C4_STATUS_RECONCILIATION_20261028.md) corrects older
next-step wording without repeating completed implementation. Signed-in draft
and filtered-history PDF/Excel downloads, permanent saved copies, supplier
confirmation, owner over-cap approval, delivery counts/approval/closure and weekly
draft schedule screens are built and verified within their recorded local scope.
The subsequent review slice above covers held saves and recorded missing/corrupt
copies locally. Closing the tab discards an interrupted save's browser recovery
record; already-issued copies remain discoverable from the server catalog.

[G5 passed all 21 steps](C4_FULL_OFFLINE_GATE_RUN_20261025.md) on its October 25
frozen source with mocked AI and fake suppliers. The original timeout's cause
remains unresolved. The subsequent [G6 result and G7 rebinding](C4_FULL_OFFLINE_GATE_RUN_20261027.md)
record G6's failed preservation audit and require a fresh frozen-source gate
before a separately authorized real-model run. **No merges from G7 preparation
until that paid run finishes.** Preparation/run status must be checked with its
operator; this document does not establish it or start either run.

Weekly scheduling logic and screens are local; Cloudflare Cron, hosted worker
operations and alerts remain open. The deferred October 24 release packet covers
only source `911fcb1` and migrations `0024`–`0034`. Current source has 45
migrations, `0000`–`0044`; the old rehearsal does not cover the additions.
Refresh the hosted ledger, backup, migration review and release candidate before
an authorized release. No fresh hosted inspection is claimed here. C4/C5/M8,
C6/M9 and C7/M10 remain open, and purchasing stays disabled.

Dated sections below retain each slice's original evidence and test counts.
Earlier next-step wording is historical where a later linked slice supersedes it.

## Owner money decisions — 2026-10-26

The owner made the four postponed M10 decisions
([decision 0006](decisions/0006-m10-payment-and-limits.md)):

1. The café pays each supplier on its existing account, and Pantrack never handles
   payment details.
2. Tax and fees count toward the limits.
3. The approved cap is the line. Totals up to it are accepted and differences are
   recorded; anything above it needs the owner's password-confirmed approval.
4. The Baldor browser-access inquiry is withdrawn. Whether Baldor's terms allow
   automated access remains open, and any real Baldor session still needs
   separate explicit authorization.

[Owner approval of over-cap supplier confirmations](C4_OVER_CAP_APPROVAL_LOCAL_EVIDENCE.md)
was subsequently built and verified locally with migration `0044`. The decision
and implementation do not close C4/C7 or their external acceptance gates.

## C2 screen-update review — 2026-10-27

The [screen-update follow-up](SCREEN_UPDATE_REVIEW_20261027.md) resolves the
70 inherited React lifecycle/dependency findings on a separate local branch
based on readability integration `6dca570`. Scoped async reads, client recovery,
rendered retry state and owned subscriptions preserve company/source binding,
typed edits and exact uncertain-save requests. The sequential focused reviews
pass; final frozen project-wide verification is recorded in that follow-up.

This is a behavior-correctness follow-up, distinct from the earlier formatting
preservation proof. JSX/visual formatting holds remain open. Local fake-response
component checks do not establish provider, pilot or operational-gate acceptance.
No API, schema, styling, purchasing gate or deployed configuration is changed.

## Latest local C4 permanent document copies in the app — 2026-10-27

The [archive app controls](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md) now let
current company owners/managers save PDF/Excel copies from a saved draft or
complete filtered history, list issued copies and download their exact original
bytes after later edits or cancellation. Stable tab-scoped requests recover lost
responses/reloads without duplicate writes. Stop-waiting preserves an uncertain
save, and damaged/missing files are visibly held for review.

The guarded API reuses the existing journal, source readers, renderers and R2
adapter. Current access, source identity, immutable metadata, bounded bytes and
hashes are checked before a file is handed to the browser. Native D1/R2 tests,
the signed-in local Worker walkthrough and independent PDF/Excel file readers
pass. All six local checks passed with 145 executed suites plus twelve Windows
skips and all 45 existing migrations. Final history-error/recovery refinements
passed the three affected suites, typecheck, build and ordinary HTTP smoke again.
The rebuilt Worker passed all four document cases with a confined fake identity
provider; nine native files passed independent readers. See the handoff for exact
evidence boundaries.

No new schema, migration, dependency or hosted binding is added. Only the isolated
fictional PO preview enables these controls; ordinary/hosted configurations stay
off. Root and hosted databases are untouched. Next document slice: read-only
review of held saves and missing/corrupt copies, now implemented in the
[subsequent local review](C4_DOCUMENT_ARCHIVE_REVIEW_LOCAL_EVIDENCE.md).
C4/C5/M8 remain open, purchasing disabled and hosted release paused.

## Latest local C4 private R2 document storage — 2026-10-26

The [private R2 object adapter](C4_DOCUMENT_ARCHIVE_R2_LOCAL_EVIDENCE.md) now
connects the existing immutable archive contract and D1 journal to local R2.
Conditional creation prevents replacement, checksummed writes capture exact
bytes, and bounded/cancelable reads preserve audit-before-refusal behavior.
Actual local Worker races create once; native D1/R2 tests cover both document
sources/formats, current authorization, tamper/missing holds and recovery in a
separate process after a saved file loses its response, without another write.

All six combined local checks passed: 143 executed suites plus twelve Windows
skips, typecheck, all 45 migration/schema checks, build, isolated migration apply
and HTTP sign-in/company-isolation smoke. All 387 relative links in the changed
handoff/status/roadmap/progress documents resolve, and whitespace checks pass.

Other contributors' weekly suggestions/schedules/screens, payment decisions and
over-cap approval changes were already merged and synced before this slice.
No schema, migration, application route/UI or deployed binding is added. The root
and hosted databases remain untouched. This is local storage evidence, not a
hosted bucket/privacy or app-download acceptance claim. Next document slice:
authorized app save/read controls, now implemented in the subsequent
[local app slice](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md). C4/C5/M8 remain open,
purchasing disabled and hosted release paused.

## Latest local C4 D1 archive journal — 2026-10-26

The [D1 archive journal](C4_DOCUMENT_ARCHIVE_D1_LOCAL_EVIDENCE.md) now has its
additive application migration, `0042`, after the receiving/counting and order-
closure migrations. It records permanent operation identity, immutable artifact
metadata, fenced attempts and retained observations. Actual SQL rechecks current
company access, the complete source and database-time lease expiry when saving.
Lost acknowledgments recover from durable identity; historical copies retain
their original bytes after PO edits or cancellation.

The prepared adapter was reused from PR 20. Receiving PRs 19/21 merged upstream
first and were rebased in without application conflicts. The temporary archive
schema fixture is removed; tests now use the application migration directly.
Fresh/populated compatibility, lifecycle and actual local D1 runtime checks pass.
All six combined local checks passed: 135 executed suites plus twelve Windows
skips, all 43 migration/schema checks, build, isolated apply and HTTP smoke.
The migration checker now validates schema-declared CHECK constraints too.
The root and hosted databases remained untouched. This journal slice added no
app route/UI or deployed R2 binding. Subsequent slices completed the local
[private R2 adapter](C4_DOCUMENT_ARCHIVE_R2_LOCAL_EVIDENCE.md) and
[app save/read controls](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md).
C4/C5/M8 stay open and release paused.

## Latest local C4 document archive contract — 2026-10-26

The [private immutable document contract](C4_DOCUMENT_ARCHIVE_CONTRACT_LOCAL_EVIDENCE.md)
now saves and verifies exact PDF/Excel copies through injected storage ports.
Company/actor/source identity, template/hash/size, permanent replay, current
access, source-change holds and retention are defined and tested. File-backed
SQLite and create-only files prove the lifecycle, including recovery in a new
process after a successful write loses its response. Historical copies survive
PO edits/cancellation; corrupt or missing files are held without overwriting.

This is a local contract slice. No app archive button, production D1 journal,
R2 adapter, route, schema or migration was added. Receiving PR 18 merged upstream
and was integrated without conflicts; its migration applies only to the isolated
task database. The root and hosted databases remain untouched. All six combined
local checks passed: 126 executed suites plus twelve Windows skips, typecheck,
all 40 migration checks, build, isolated migration apply and HTTP smoke.
Independent PDF/Excel readers passed. Storage integration remains separate.
The subsequent [D1 journal](C4_DOCUMENT_ARCHIVE_D1_LOCAL_EVIDENCE.md) now adds
its application migration after receiving. The subsequent
[R2 adapter](C4_DOCUMENT_ARCHIVE_R2_LOCAL_EVIDENCE.md) and
[app controls](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md) also pass locally.
C4/C5/M8 remain open; hosted release stays paused.

## Latest local C4 product history filters — 2026-10-26

The [saved-product filter](C4_HISTORY_PRODUCT_FILTERS_LOCAL_EVIDENCE.md) now
matches saved line descriptions, supplier SKUs or product IDs across the manager
history list and complete PDF/Excel exports. It combines with dates, suppliers
and statuses and retains every line of each matching order. Current saved
revisions drive matching; live catalog renames do not alter saved history.

The implementation reuses the existing contracts, serializers and download
lifecycle. A deterministic regression and the actual Worker verify paging
without overlap for tied timestamps and multiple matching lines. All six local
checks passed on the combined source: 123 executed suites plus twelve Windows skips,
typecheck/build, all 39 migration checks, isolated apply and HTTP smoke. Nine real browser
downloads, independent file readers, input/navigation cancellation, role/change
guards and desktop/mobile/keyboard checks passed. Read/export paths preserved
every application table.

No schema, migration, dependency or business data change was introduced by this
filter. Supplier-confirmation PR 17 merged upstream during final sync and was
integrated cleanly, with its migration checked only in the isolated test database.
The root and hosted databases were untouched. The subsequent
[immutable private document contract](C4_DOCUMENT_ARCHIVE_CONTRACT_LOCAL_EVIDENCE.md)
now passes locally; its subsequent
[D1 journal](C4_DOCUMENT_ARCHIVE_D1_LOCAL_EVIDENCE.md),
[R2 adapter](C4_DOCUMENT_ARCHIVE_R2_LOCAL_EVIDENCE.md) and
[app controls](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md) complete local persistence. C4/C5/M8 remain open; hosted release stays paused.

## Latest local C4 history date filters — 2026-10-26

The [creation-date range slice](C4_HISTORY_DATE_FILTERS_LOCAL_EVIDENCE.md) now
shares inclusive From/To days between the manager history list and complete
PDF/Excel exports. New York is the default, with UTC selectable. DST, open ranges,
original creation dates after edits and precise boundaries are verified; files
retain their criteria and time-zone provenance. Invalid ranges keep applied
results, and changing dates or zone cancels pending exports.

The seven merged commits through `2d7e49f` were synced first. The then-open supplier-
confirmation PR used different application files; its subsequent merge is recorded
with the product-filter integration above.
All six local checks passed: 119 executed suites plus twelve Windows skips,
typecheck/build, all 38 migration checks, fresh isolated apply and HTTP smoke.
Nine real-app downloads, independent readers, desktop/mobile/keyboard behavior,
in-range changes, out-of-range changes, revocation and zero export writes passed.

No migration or company time-zone/budget setting changed in this feature. The
original root and hosted databases were untouched. The subsequent
[product filters](C4_HISTORY_PRODUCT_FILTERS_LOCAL_EVIDENCE.md) now apply to the
same history and exports. C4/C5/M8 remain open; the hosted
release stays paused.

## Latest local C4 filtered history exports — 2026-10-25

The [complete filtered-history exports](C4_FILTERED_HISTORY_EXPORTS_LOCAL_EVIDENCE.md)
now download PDF or native Excel for every matching current saved draft across
pages. They reuse the existing criteria, validators and document/download engines.
Company owner/manager access and the matching snapshot are checked before
generation and again before download. Canceled records stay clearly labeled as
history; oversize results are refused in full, with no partial file.

Both newly merged owner spending-limit PRs were integrated without application
file conflicts. All six local checks passed on the combined source: 116 executed
suites plus twelve Windows skips, typecheck, build, all 37 migration checks,
isolated local apply and HTTP smoke. The signed-in browser proved all 33 matches
from page two, filtered/canceled files, cancel/retry/refresh, access/change holds,
101-record refusal and desktop/mobile/keyboard behavior. Independent readers
verified the actual downloads. Export reads preserved every application table.

This feature adds no migration. Incoming owner-limit migrations `0035`/`0036`
were checked only in the isolated test database; the root and hosted databases
were untouched. The subsequent [creation-date filters](C4_HISTORY_DATE_FILTERS_LOCAL_EVIDENCE.md)
now apply to the history list and complete exports. Later local slices also
completed product filters, saved artifacts and receiving; see the current local
position above for their scope. C4/C5/M8 remain open; the hosted release stays paused.

## Latest local C4 history filters — 2026-10-25

The [saved-PO history filters](C4_PO_HISTORY_FILTERS_LOCAL_EVIDENCE.md) add
search, status and supplier criteria to the existing manager list. They apply
before pagination and bind current company membership to each read, including
empty pages. Apply/Clear reset paging, and delayed responses cannot overwrite a
newer search or another company. Existing detail/review/download behavior passed.

All six local checks passed: 106 executed suites plus twelve Windows skips,
typecheck, build, all 35 migration checks, fresh local apply and HTTP smoke.
The signed-in browser walkthrough covered 33 POs, pagination, literal characters,
retry, no matches, real permission refusal, and desktop/mobile/keyboard behavior.
Every application table stayed unchanged by the read/detail/export sequence.
No new schema or migration was needed.

Before this slice, the four completed export/integration commits were pushed
to GitHub at `336c447`; [Windows and Ubuntu CI](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/40249939780)
both passed. No open PR or overlapping shared history-file work was found.
The subsequent [complete filtered export](C4_FILTERED_HISTORY_EXPORTS_LOCAL_EVIDENCE.md)
now uses an authorized all-matches snapshot. C4/C5/M8 remain open; the hosted
release is paused.

## Latest local C4 manager downloads — 2026-10-25

The [signed-in download controls](C4_SAVED_DRAFT_DOWNLOADS_LOCAL_EVIDENCE.md)
now connect PDF/Excel to the manager's current saved draft. They reuse the
existing API/formatters, check current company access/revision before generation
and again before file handoff, and cancel when editing, leaving or switching
companies. Busy/cancel/retry/reload states and the locally served licensed font
are verified in the real local app. Six downloaded files passed independent
inspection; desktop/mobile and real revocation/stale/canceled paths passed.

The other contributor's merged G5 work and our two local export commits were
combined without conflicts. All six local checks passed on that combined source:
105 executed suites plus 12 Windows skips, typecheck, build, all 35 migration
checks, fresh local apply and HTTP smoke. Local production-bundle assets and
anonymous export refusal passed too. The prior G5 result retains its own scope.

Current saved-draft downloads are complete locally. Their history search/status/
supplier follow-up is now recorded above. C4/C5/M8 remain open and the online release stays
deferred; no provider/purchasing gate or schema changed.

## Latest local C4 saved-draft documents — 2026-10-25

The [saved-draft document adapter](C4_SAVED_DRAFT_DOCUMENTS_LOCAL_EVIDENCE.md)
now generates PDF/XLSX from the existing authorized export response, including
manual/non-stock items, saved supplier packs and reviewed revisions. It reuses
the existing PDF layout and Excel escaping engines. Ten actual local browser
downloads passed independent inspection, with exact quantities, missing/zero
prices, revision/draft labels and a readable 50-item PDF. The full suite passed:
103 executed suites plus ten explicit Windows skips.

This completes the saved-document adapter locally. Its signed-in controls,
authorized fetch, selection/error states and font asset are now recorded above.
C4/C5/M8 remain open, and
the online release remains deferred. No API/schema or purchasing gate changed.

## Latest local C4 saved-draft export snapshot — 2026-10-24

The [saved-draft export foundation](C4_SAVED_DRAFT_EXPORT_LOCAL_EVIDENCE.md)
adds a read-only JSON endpoint for an explicitly selected current PO revision.
Server-side owner/manager membership, company, revision and cancellation checks
are bound to one database read. Saved manual/non-stock/proposal/registry values,
missing prices and exact quantities are preserved without database/provider
writes. Full local checks passed: 102 executed suites plus ten Windows skips,
typecheck, build, all 35 migration checks, fresh local apply and HTTP smoke.
A separate real-framework check passed with the preview gate temporarily enabled.

This completes the permission/revision foundation locally; it adds no migration
or signed-in download buttons. Its PDF/XLSX adapter is now recorded above;
manager-screen wiring is also verified locally above. C4/C5/M8 remain
open, and the online release remains deferred.

## Latest local C4 draft Excel — 2026-10-24

The [fictional Excel slice](C4_DRAFT_XLSX_LOCAL_EVIDENCE.md) adds a genuine XLSX
download beside PDF/CSV in the isolated preview. Draft/Lines sheets retain exact
text quantities, estimates, revisions, supplier context and review warnings,
with filterable/frozen headings and safe literal cells. Missing prices remain
unavailable; oversized or ambiguous values are refused without truncation.
Typecheck, build, all 35 migration checks, 100 executed suites plus ten Windows
skips, actual Edge downloads and independent ZIP/XML/openpyxl checks passed.
Repeated exports preserve fictional source/DB snapshots and make no provider calls.

This is local preparation only. C4/C5/M8 remain open, and the online release
stays deferred. The server-authorized, revision-bound saved-draft export
foundation is now recorded above; document generation and signed-in manager
controls remain separate outcomes.

## Latest local C4 draft PDF — 2026-10-24

The [fictional draft PDF slice](C4_DRAFT_PDF_LOCAL_EVIDENCE.md) adds Download PDF
to the isolated draft/CSV preview. Supplier/account/location, proposal revisions,
whole packs, exact stock quantities, estimates and review warnings are preserved.
Every page is labeled as a fictional draft, missing prices stay unavailable,
and invalid sources are blocked. Typecheck, application build, migration checks,
99 executed suites plus ten Windows skips, actual Edge downloads and independent
PDF reading/rendering passed. Export leaves fictional source/DB snapshots intact.

This is local preview preparation only; no app API/schema or hosted deployment
changed. C4/C5/M8 remain open and the online release below remains deferred.
The follow-up Excel slice is recorded above; saved-draft integration remains separate.

## Latest development-release preparation — 2026-10-24

The [C2 release packet](C2_DEV_RELEASE_PREPARATION_20261024.md) is technically
prepared for application commit `911fcb1`. The October 24 read-only inspection confirmed
the online Worker still runs `65373b3` and D1 still has `0000`–`0023`: all eleven
`0024`–`0034` migrations remain pending. Windows and Ubuntu GitHub CI passed for
`911fcb1`. Clover sync remains disabled, the expected nine secret-binding names
remain present, and no cron schedules are configured.

A private hosted backup was restored and upgraded locally: all 66 original
application/ledger tables and 474 rows were preserved, and 40 new tables stayed
empty. The resulting schema matched that frozen candidate. Fresh local Wrangler apply,
focused tests, build, frozen deployment dry run, production-bundle local HTTP
and maintenance-response checks passed. The packet records a file-import plan
for the used `0027`/`0029` splitter grouping issues and coordinated `0034` fencing.

**The online update is deferred at the owner's request.** The owner confirmed
test data and no repository connected under Cloudflare Builds, then asked to
skip this release for now. The Builds report is owner attestation; API reads
still return 403. Keep the prepared candidate and private backup, and perform no
maintenance, remote migration or deployment until the owner requests resumption.
Local work may continue independently. No supplier/model execution or milestone
acceptance is advanced. The retained packet does not cover later source or
migrations `0035`–`0044`; refresh preparation before any authorized release.

## Latest desktop verification — 2026-10-22

The clean checkout was fast-forwarded by 26 commits to GitHub `main` at
`7a516ea`. The [C2 local-readiness task](C2_LOCAL_READINESS_20261022.md) reproduced
the startup timeout, then restored local startup by excluding generated
runtime/state directories and other worktrees from Vite file watching. Source
edits still publish reloads. The final six-command pipeline passed: 98 executed
test suites plus ten explicit Windows skips, all 35 migration checks, build,
local migration application with nothing pending, and the fictional HTTP smoke.
Existing business rows and saved configuration were preserved.

This was desktop evidence only. Hosted facts and GitHub CI have since been
refreshed in the October 24 preparation above; signed-in hosted acceptance,
C4 browser/model gates and milestone completion remain separate.

## Verified snapshot — 2026-10-14

**The development foundations are accepted; the project is not ready for a real
café or production launch.** A1–A7, B1–B7 and C1–C2 are checked in the roadmap,
within their recorded development or sandbox scope. A8/M7 and C4/C5/M8 remain
open. B8/M6 remains on hold for Toast approval/testing access.

| Area | Verified position | Limit or next gate |
| --- | --- | --- |
| Shared source | GitHub `main` is `911fcb1`, including the October 20 fixes and October 22 local-startup repair. | The October 24 release packet prepares this application source; it has not been deployed. |
| GitHub verification | The [full Windows/Ubuntu CI run](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/39869805536) passed at `911fcb1`; today's API read also confirms successful Supabase Preview. | These are source/CI checks; they do not prove hosted signup/recovery, provider behavior or C4 acceptance. |
| Desktop local startup | The October 22 [C2 watcher repair and complete local pipeline](C2_LOCAL_READINESS_20261022.md) passed, including HTTP startup and actual source reloads. | Ten POSIX-specific suites are skipped on Windows. Earlier internal-runner failures remain historical; this is not a clean-cache reliability matrix, hosted validation or C4 acceptance. |
| Six correctness/security fixes | All six are locally closed; BUG-01 was already on `main`, and PR #9 integrated BUG-02–06. The final stacked local evidence records 82 suites and the full pipeline. | These fixes do not constitute a full security review or hosted acceptance. See the [fix checklist](CORRECTNESS_SECURITY_FIX_CHECKLIST.md) and [original local integration evidence](BUG06_COUNT_RECEIPT_RACES.md); current combined-source verification is recorded separately. |
| New C4 AI evidence | The [fresh full-gate attempt](C4_FULL_OFFLINE_GATE_20261014.md) stopped at reliability job 5; its partial cart, unresolved attempt and failed audit remain retained. The [credential-audit repair](C4_CREDENTIAL_AUDIT_REPAIR_20261015.md) passed locally. The October 15 [display-on investigation](C4_SECOND_ADDITION_DISPLAY_ON_20261015.md) then passed twelve fresh jobs with 1,500 ms delays, sixty mocked requests, healthy power evidence and the 95-suite preparation pipeline: **not reproduced with display on; cause unresolved**. | C4/M8 and real-model acceptance remain open. Both invocations are consumed; no retry is authorized. Owned cleanup and business preservation passed; strict artifact preservation found seventeen changed older browser cache/QuotaManager files. Historical carts/holds remain retained. Separately scope causal investigation/repair or a fresh complete gate; paid execution stays blocked. |
| C4 preservation preflight | The [source-only profile guard](C4_PROFILE_PRESERVATION_PREFLIGHT_20261015.md), [stopped legacy cleanup](C4_LEGACY_PROFILE_CLEANUP_20261015.md) and [verification repair](C4_LEGACY_VERIFICATION_REPAIR_20261015.md) remain recorded. The [single remaining-profile attempt](C4_REMAINING_PROFILE_CLEANUP_20261015.md) passed eight focused suites and the 99-suite/full preparation pipeline, then stopped after SIGTERM only to leader 30082: captured helper 30095 had changed identity in a bracketed observation. | Eighteen historical processes are now gone; nine original processes rooted at 30474 and one live lock reference still block idle preflight. PID 4303 is absent, all 46 worker locks remain unarchived, and task guards are cleared. Both maintenance invocations are consumed; no retry or idle baseline followed. The earlier seventeen-file failure, partial cleanup audits and unresolved causes remain retained. |
| C4 isolated shutdown diagnosis | The [disposable-browser diagnostic](C4_SHUTDOWN_OBSERVATION_DIAGNOSIS_20261015.md) passed five focused suites, type checking, 100 test suites and build. Its sole invocation stopped during the first case after recording unchanged start times, changed command/executable metadata and a zombie transition; its additional metadata check labeled that `process_instance_changed`. | Matrix blocked: one attempted case, zero completed, eleven unstarted. All nine fixture processes are gone without additional cleanup signals; historical processes, all 46 locks, evidence, carts, business rows, budgets and consumed records are preserved. The diagnostic label overstates the metadata evidence. Repair diagnostic classification from the retained observation before separately scoping a fresh isolated run; no verifier-policy change, maintenance retry or historical cause determination followed. |
| C4 diagnostic observation repair | The [source-only repair and offline replay](C4_SHUTDOWN_OBSERVATION_REPAIR_20261015.md) passed five focused suites, type checking, 100 test suites and build. It observes shutdown text/zombie transitions without claiming PID reuse, independently detects helper 61598 despite the leader's first verifier failure, and retains primary diagnostic failures separately from audit failures. | Proof is offline: exit follows a simulated complete absence snapshot. Existing verification/signal/disposal policy, fixed root/matrix and consumed records are unchanged. No browser run, execution allowance or idle baseline was created. Historical evidence/business state, nine process identities and all 46 locks are preserved. Separately scope a fresh disposable matrix; C4/M8 and historical causes remain open. |
| C4 real lifecycle validation | The [single hardened-lifecycle Chrome matrix](C4_BROWSER_LIFECYCLE_VALIDATION_20261015.md) passed eight focused suites, type checking, 103 suites and build, then completed all twelve collected version-two cases. Independent audits passed: **reproduced**, four protocol-close signature cases, zero audit failures. | Historical identities, all 46 locks, protected evidence, carts, business rows, budgets and prior consumed attempts are preserved. Seven profile changes were confined to the profile already active initially. Invocation consumed; C4/M8, historical causes and the later idle gate remain open. Separately scope historical verification/disposition review; no cleanup or gate follows. |
| C4 historical shutdown review | The [read-only review and disposition plan](C4_HISTORICAL_SHUTDOWN_REVIEW_20261016.md) independently rechecked the twelve retained real cases and refreshed nine historical identities, canonical executable/profile ownership, all 46 lock metadata records and PID-4303 absence. Five completed protocol cases retain strict identity refusals; four match the narrower signature. Three simulated suites passed; executable source is unchanged. | The historical 30095 sample lacks transition-time start/command evidence, so its cause remains unresolved. Next: source-only separation of maintenance waiting from strict signal authorization, then separately scope one remaining-instance/stale-lock maintenance task. No cleanup, invocation, idle baseline or acceptance advance occurred. C4/M8 remain open. |
| C4 maintenance observation refinement | The [source-only refinement](C4_MAINTENANCE_OBSERVATION_REFINEMENT_20261016.md) passed 32 simulated actual maintenance lifecycles, independent auditing, five retained-transition replays, nine focused suites, type checking, 104 suites and build. Version-two inputs precede decisions; bounded waiting records terminal transitions separately from strict pre-signal checks. | Signal/reconciliation/consumption/archive primitives are unchanged. Historical identities, all 46 locks, evidence, business rows, budgets and consumed attempts are preserved; six profile differences are confined to the already-active profile. No cleanup, allowance or real validation ran. Next separately scope the one-instance/stale-lock maintenance plan and its collected evidence/idle gates; C4/M8 and historical causes remain open. |
| C4 single-instance maintenance preparation — Lane A | The [fixed runner/binding/adapter preparation](C4_SINGLE_INSTANCE_MAINTENANCE_PREPARATION_20261016.md) passed 21 injected controller modes plus concurrency/reuse/evidence-ownership cases, independent lock/process/stability checks, ten focused suites, type checking, 105 suites and build. Eight retained simulated proofs passed its offline audit and all failed the collected-evidence gate. Independent historical/business preservation passed; seven profile differences are confined to the already-active profile. | This result covers Lane A's original snapshot; combined verification and stricter proof reassessment are recorded below. No execution root, allowance, historical signals, lock archival, idle baseline or acceptance advance was created; C4/M8 remain open. |
| C4 combined maintenance preparation | The [parallel integration](C4_MAINTENANCE_PARALLEL_INTEGRATION_20261016.md) selectively integrates Lane B's auditor and adversarial suite, preserving its API. Thirty-two simulated lifecycles, 46 forged-proof refusals, two malformed-sample refusals, fixed-adapter optimization refusal, eleven focused suites, type checking, 106 suites and build passed on the combined frozen source. Seven retained proofs are valid offline; one deliberate permanent-write proof is held as truncated, with its primary retained. All eight fail collected acceptance. Independent historical/business preservation passed; six profile differences are confined to the already-active profile. | Source preparation is integrated; real maintenance remains separately scoped with immediate revalidation. No historical cleanup, lock archival, invocation/allowance, idle baseline or acceptance advance ran. C4/M8 and historical causes remain open. |
| C4 single-instance maintenance plan | The [read-only planning observation](C4_SINGLE_INSTANCE_MAINTENANCE_PLAN_20261021.md) found all nine captured 30474 members absent without a reboot. Active-profile writes ended at about 11:01 on 2026-10-21; exit cause unobserved. PID 4303 is absent, no process references a historical profile, and both preflight reads return `idle`. All 46 locks match exactly and no inactive profile changed. | Point observations only, not collected evidence. The fixed runner would now refuse at target validation: the owner retired it unexecuted and excluded stale-lock archival. Next: a source-only, signal-free observation-baseline entrypoint, then one separately authorized run. No signal, guard, archive, invocation, baseline or acceptance advance occurred; C4/M8 remain open. |
| C4 observation-baseline source | The [signal-free baseline entrypoint and independent auditor](C4_OBSERVATION_BASELINE_SOURCE_20261021.md) passed its focused offline lifecycle suite. That suite covers reuse, a race, reappearance, PID reuse, a live-lock flip, lock/singleton changes, write/audit failures and primary-failure preservation, with zero signal calls. Three planted defects were caught. Type checking, 109 suites and build passed. A live read-only dry check found every gate currently satisfiable. | No root, invocation or baseline was created, and no preservation audit was run for this source task. Next: one separately authorized Task 2 run with its documented preparation order. C4/M8 remain open. |
| C4 observation-baseline run | The [single authorized run](C4_OBSERVATION_BASELINE_RUN_20261021.md) **passed** and published a fresh baseline, with zero signals. All 27 historical PIDs and PID 4303 are absent. Preflight was idle throughout and all 46 locks are exact. Two equal 353,361-entry fingerprints were taken 6.83 s apart. Drift since 2026-10-16 is confined to the already-active profile. 24,564 evidence files, 494 carts and 46,678 business rows across 118 databases are preserved, and reserved exposure is unchanged. | Invocation consumed. Two uninvoked preparations exposed and fixed auditor scope defects first. This unblocks consideration of a separately scoped fresh full offline gate; it does not close C4/M8 or explain historical causes. |
| C4 fresh full offline gate scope | The [read-only scope](C4_FULL_OFFLINE_GATE_SCOPE_20261021.md) confirms that the existing runner is bound to the consumed October 14 root and source. Its preservation audit cannot open sidecar-less WAL copies and audits a hand-picked database set. | Next: G1, a source-only rebinding to a fresh root/policy with corrected preservation and the display-on power guard; then G2, one separately authorized run. A repeat second-addition failure would route to causal investigation. Nothing ran; C4/M8 remain open. |
| C4 full gate rebinding (G1) | The [source-only rebinding](C4_FULL_GATE_REBINDING_20261021.md) moves the gate to a fresh root and refuses the consumed October 14 root; the policy is unchanged. It adds a fixed capture over every local database, read-only WAL-copy opening, and a pre-invocation check that the published baseline still holds. Focused suites, type checking, 110 suites and build passed. The live `before` dry run passed. | The owner chose an external `caffeinate -di` for G2, with a repeat second-addition failure routing to investigation. Next: G2, one separately authorized gate run. Nothing ran; C4/M8 remain open. |
| C4 fresh full offline gate (G2) | The [single authorized gate](C4_FULL_OFFLINE_GATE_RUN_20261021.md) passed steps 1–14 under `caffeinate -di`. Reliability passed **30/30 ready** (300 mocked requests), and Metadata, served, safety, faults and all six pipeline commands passed. It stopped at step 15: `finishOfflineFixture` vacuums into a case directory that does not yet exist. All final audits passed; no historical row was changed and there were zero real requests. | Invocation consumed with six unrun steps. The reliability pass is not a causal finding. Next: a source-only repair of the cleanup directory with a regression test, then a separately authorized fresh gate. C4/M8 remain open. |
| C4 gate cleanup repair | `finishOfflineFixture` now creates the private case directory before `VACUUM INTO` and refuses symlinks. A [real-SQLite regression](C4_FULL_OFFLINE_GATE_RUN_20261021.md#repair--2026-10-21) covers it, and reverting the fix fails the suite. Type checking, 110 suites and build passed. | No real-browser check ran. G2's 133 recorded task profiles break G1's exact-baseline pre-check. Next: rebinding with a choice between allowing recorded gate profiles (recommended) or a fresh baseline, then a separately authorized gate. C4/M8 remain open. |
| C4 gate rebinding for the next gate | The owner chose to allow recorded gate profiles. The [rebinding](C4_FULL_GATE_REBINDING_20261022.md) consumes the G2 root and binds `…-20261022`. The pre-check accepts drift only inside profiles recorded by a consumed, invoked gate whose retained audits pass and whose referenced evidence is unchanged. Seven planted defects were caught. Type checking, 110 suites and build passed. A live read-only pre-check passed: 32,366 changed entries, all inside G2's 133 recorded profiles. | Nothing ran or was written. Next: one separately authorized fresh gate under `caffeinate -di`, whose step 15 is the first real-browser run of the cleanup repair. C4/M8 remain open. |
| C4 fresh full offline gate (G3) | After a CI portability fix (both platforms green), the [single authorized gate](C4_FULL_OFFLINE_GATE_RUN_20261022.md) passed **steps 1–20**. That includes 30/30 reliability and step 15, the first real-browser confirmation of the cleanup repair. It stopped at step 21, `cart:manager:check:launcher` (exit 1), about 9 s after the launcher's graceful restart. All final audits passed; no historical row changed and there were zero real requests. | Invocation consumed. The step-21 cause is not established because the safe log kept no error text. Next: an authorized isolated reproduction and repair, then rebinding and a separately authorized gate. C4/M8 remain open. |
| C4 step-21 reproduction and repair | An isolated clean-clone reproduction found a [harness restart race](C4_FULL_OFFLINE_GATE_RUN_20261022.md#step-21-cause-harness-restart-race--2026-10-24): Vite's reconnect reload aborted the post-restart navigation, and the cleanup assertion masked that error. The check now leaves the page before the restart and keeps the original failure; the launcher reports its cleanup categories. Six planted defects were caught; 111 suites passed; the real check passed 3/3 in isolation. | Gate not re-run. A read-only pre-check found four worker locks left by G3's deliberate crash scenarios. The rebinding needs an owner decision on them. C4/M8 remain open. |
| C4 gate rebinding for G4 | The owner chose to account for gate-left locks. The [rebinding](C4_FULL_GATE_REBINDING_20261024.md) consumes G3's root and binds `…-20261024`. The pre-check accepts an extra worker lock only if a consumed, passing gate recorded its profile, it holds that gate's recorded PID and its owner is gone; the 46 historical locks stay exact. Failed step logs now keep a fixed-shape summary (exit, error classes/codes, timeouts, repository file:line, cleanup categories) and never message text. Fifteen planted defects were caught; 113 suites passed. A live read-only pre-check passed with 4 accounted locks and 80,692 entries inside 329 recorded profiles. | Nothing ran or was written. Next: the separately authorized preparation, then one gate run under `caffeinate -di`. C4/M8 remain open. |
| C4 fresh full offline gate (G4), repair and G5 rebinding | The [single authorized gate](C4_FULL_OFFLINE_GATE_RUN_20261024.md) passed **steps 1–20** (30/30 reliability) and stopped at step 21 after that check's body passed. The new failure summary pinned the final graceful stop. The check revoked the supervisor's credential before stopping the launcher, so a discovery poll stopped it with exit 1, which an isolated revoke-then-stop run confirmed. Cleanup now stops the launcher first, then revokes and verifies HTTP 401 against the app alone. Nine planted defects were caught and one equivalent mutant noted; 113 suites passed, and the real check passed 3/3 in an isolated clone. The rebinding consumes G4's root and binds `…-20261025`; a live read-only pre-check passed with 8 accounted locks inside 527 recorded profiles. | All final audits passed and the invocation is consumed. Next: a separately authorized G5 preparation and gate run. C4/M8 remain open. |
| C4 fresh full offline gate (G5) | The [single authorized gate](C4_FULL_OFFLINE_GATE_RUN_20261025.md) **passed all 21 steps** on frozen source `4e986126…`, including 30/30 reliability, 50 AI-safety cases and step 21's first in-gate pass of both launcher repairs. Final audits passed: 179 credentials revoked with HTTP 401, processes and ports clear, and no historical row changed across 424 databases. Local mocked-provider evidence only. | The gate's own status keeps the second-addition timeout's original cause unresolved. No checkbox advances; C4/M8 remain open for the roadmap's remaining outcomes. |
| C4 G6 rebinding for the real-model test | The owner asked to run the real-model test. Its paid allowance needs a passing gate on the current source, which later work changed. [The rebinding](C4_FULL_OFFLINE_GATE_RUN_20261025.md#rebinding-for-g6) consumes G5's root and binds `…-20261027`; policy, steps, thresholds and allowance code are unchanged. A read-only live baseline check, with writes blocked, passed: baseline `8ee75de7…`, 46 historical locks exact, 12 gate locks accounted, and the 176,277 changed entries all inside the 719 recorded profiles. | Next: preparation on the merged source, then the owner's single G6 invocation. The paid matrix needs separate explicit authorization after G6 passes. No merges between preparation and the paid run. C4/M8 remain open. |
| C4 fresh full offline gate (G6) and G7 rebinding | The [single authorized gate](C4_FULL_OFFLINE_GATE_RUN_20261027.md) **passed all 21 steps** (30/30 reliability, 50 AI-safety cases), and credential, process, evidence and consumption audits passed. **Preservation failed:** the cart-review database was captured at migration `0034`, and the gate's cart preview applied `0035`–`0044` during step 1. That added six null columns to 838 spending-limit rows, whose original values all still match. The rebinding consumes G6 and binds `…-20261031`. Capture and the pre-check now refuse a migrated state that is not at exactly the source's migrations. By owner decision, G6's profiles count only via exact pins of its two audit files. A read-only live check passed: 45 migrations in both states, 16 gate locks, 914 recorded profiles. 13 of 14 planted defects were caught; the other is equivalent. | The real-model test has not run. Next: G7 preparation on the merged source, the owner's single invocation, then separate explicit authorization for the paid matrix. No merges between preparation and the paid run. C4/M8 remain open. |
| C4 G7 gate, paid-run attempt and repair | [G7](C4_FULL_OFFLINE_GATE_RUN_20261031.md) **passed all 21 steps and every final audit** on source `524b4821…`. The owner then authorized the paid run. It stopped before preflight, with **zero provider requests and no reservation**. Since 2026-10-20 the paid command's bundle had inlined `sites-env.mjs`, whose directory change from the generated module landed in `.sites-runtime`. The one-level-deep offline bundles land correctly by coincidence. The repair builds the paid evaluation through one shared build that keeps the seeder and `sites-env` external, with a new suite that loads it at the real depth. It retires the exactly pinned, expired, never-used allowance only if nothing was reserved after it, and binds G8 to `…-20261101`. 17 of 18 planted defects were caught; the other is equivalent. A read-only live pre-check passed. | The paid matrix has not run. Next: G8 preparation, the owner's single invocation, a pre-authorization check of the real paid build, then fresh explicit authorization. C4/M8 remain open. |
| C4 G8 gate and paid real-model matrix | [G8](C4_FULL_OFFLINE_GATE_RUN_20261101.md) **passed all 21 steps and every final audit** on source `4920212e…`. The real paid build was checked before authorization. On the owner's fresh authorization, the matrix ran all **72 requests** at about $0.07 recorded usage ($1.13 reserved; the ledger now totals $2.05 of $5). **11 of 12 cases passed**, with 0 external requests and 0 checkouts. Compact/ambiguous was held for review, but by the fail-closed completion guard: the model's Metadata verifier returned `completed: false`, unsure about availability shown only by the add-to-cart control. The matrix therefore did not pass. | Next, by owner decision: keep the strict rule and clarify the verifier's availability evidence, then G9 and the one remaining paid matrix on fresh authorization. C4/M8 remain open. |
| C4 availability evidence and G9 binding | By owner decision the strict completion rule stays. [This change](C4_AVAILABILITY_EVIDENCE_20261104.md) gives product extraction and the Metadata verifier one shared availability rule: an enabled add-to-cart control without out-of-stock text means available, and a disabled control or such text means unavailable. Reader and real-browser metadata checks require it. Also by owner decision, the 30 browser profiles changed outside any gate on 2026-11-04 (the paid matrix and offline checks) are accepted only while each matches an exact fingerprint pin; 4 of 4 planted defects were caught. G9 binds `…-20261104`, and the next allowance follows the consumed 2026-11-04 one. A read-only live pre-check passed. | Next: G9 preparation, the owner's single invocation, then the loopback services, the paid-build check and fresh explicit authorization for the one remaining matrix. C4/M8 remain open. |
| C4 G9 gate and G10 binding | [G9](C4_FULL_OFFLINE_GATE_RUN_20261104.md) **passed steps 1–14** (30/30 reliability, 50 AI-safety cases), then **stopped at step 15**. In the deterministic `final-baseline_changed` browser scenario, which has no AI reader, the worker failed at the catalog stage before its third addition. The job was held safely, and **every final audit passed**. That code is unchanged since G8, which passed it. Seven isolated repetitions outside the gate all passed, so the stall is rare and unattributed. G10 binds `…-20261105`, with allowances unchanged. A read-only live pre-check passed. | The paid matrix has not run. Next: G10 preparation, the owner's single invocation, then the loopback services, the paid-build check and fresh explicit authorization. If step 15 stalls again, diagnose before gating. C4/M8 remain open. |
| C4 G10 gate, frozen-tab recovery and G11 binding | [G10](C4_FULL_OFFLINE_GATE_RUN_20261105.md) **passed steps 1–14**, then **stopped at step 15** (deterministic `rows/malicious`, catalog stage, after two additions). The job was held safely, and **every final audit passed**. Owner-approved diagnosis outside the main checkout found a rare Chrome tab freeze (11 of 263 rounds): the stuck tab and new CDP connections stop answering while a new tab in the same browser loads normally. Relay, store, data, load and favicon are ruled out. The worker now moves once per job to a fresh tab for read-only pages, and after an addition only when the store confirmed it with `303` to `/cart`; it never resubmits. Four new real-browser cases cover it, and 75 side-by-side rounds passed. A natural freeze has not yet been observed being recovered. G11 binds `…-20261108`; a read-only live pre-check passed. | The paid matrix has not run. Next: G11 preparation (including migration `0045`), the owner's single invocation as the final test, then the loopback services, the paid-build check and fresh explicit authorization. C4/M8 remain open. |
| C4 G11 gate, paid matrix and G12 binding | [G11](C4_PACK_LABEL_EVIDENCE_20261109.md) **passed all 21 steps and every final audit** on source `4997d07e…`; the fresh tab was used only by its four staged cases. On the owner's fresh authorization, the paid matrix stopped after its first case, rows/normal, at about $0.008 recorded usage ($0.13 reserved; the ledger now totals $2.18 of $5). After two additions, the model's Metadata verifier returned `completed: false` for the correct verbatim cups label `sleeve of 50`, so the fail-closed guard held the job; 0 external requests and 0 checkouts. By owner decision the strict rule stays: extraction and the verifier now share a pack-label rule, and checks require it. Also by owner decision, the three historical locks G11's checks reclaimed after a port-derived name match are accepted only while absent, and the paid run's one profile is pinned exactly; 6 of 6 planted defects were caught. G12 binds `…-20261109`; a read-only live pre-check passed. | The paid matrix has not passed. Next: G12 preparation, the owner's single invocation, then the loopback services, the paid-build check and fresh explicit authorization. C4/M8 remain open. |
| C4 G12 gate, second paid matrix, verifier rehearsal and G13 binding | [G12](C4_VERIFIER_REHEARSAL_20261109.md) **passed all 21 steps and every final audit** on source `0ea7d815…`. On the owner's fresh authorization, the paid matrix stopped after its first case at about $0.004 recorded usage ($0.06 reserved; the ledger now totals $2.24 of $5). The verifier returned incomplete for coffee, noting a missing "pack label" field; a field-name mismatch is the likely but unconfirmed cause. The job was held before any addition, with 0 external requests and 0 checkouts. By owner decision, a reviewed recorded-verifier rehearsal now precedes G13: per-kind field contracts; a worker-driven offline recorder; a manifest that samples each group twice plus four real extraction pairs; a one-use authorization; saved attempts and refusals; and an atomic matrix-reserve floor. The matrix now asserts each case's durable hold reason, and the gate audit no longer reads reserved `_cf_` tables. 21 of 21 planted defects were caught. Verification also showed that a sleeping display stalls the worker's browser clicks, the likely cause of the G9/G10 stalls, so browser runs need the display awake. The second paid run's one profile is pinned exactly. G13 binds `…-20261110`; a read-only live pre-check passed. | The paid matrix has not passed. Next: record and plan in a synced worktree, one authorized rehearsal in main, then G13 only if every check and extraction is complete. C4/M8 remain open. |
| C4 fourth settlement, G17 gate and seventh paid matrix | A [fourth settlement](C4_DUPLICATE_INDEX_20261110.md#fourth-settlement-and-rehearsal) recorded $0.132 (the owner's balance showed $0.08 billed), and the rehearsal read all 23 pairs correctly, including all 12 baseline carts, with 46 of 48 checks complete; the two incomplete checks were one request that had passed 4 of 4 before, and the owner chose to proceed. [G17](C4_DUPLICATE_INDEX_20261110.md#g17-outcome) **passed all 21 steps and every final audit** on source `4bea8d49…`, and all 24 served cases were `extractionComplete`. On the owner's fresh authorization, the [paid matrix](C4_DUPLICATE_INDEX_20261110.md#seventh-paid-matrix) **passed all 12 cases** with `acceptanceComplete` true: the four ready cases reached the exact fixture cart and the eight review cases were held as `changed_product`. About $0.094 recorded usage ($1.24 reserved); 0 external requests and 0 checkouts. This is local real-model evidence against the fictional storefront only. A [fifth settlement](C4_DUPLICATE_INDEX_20261110.md#fifth-settlement-billing-comparison) covered the rehearsal and paid run together: $0.16 billed against $0.233 recorded, settled at the recorded figure (the ledger totals $1.00 of $5). | Manual timing comparison and supplier compatibility remain pending. C4/M8 remain open. |
| C4 third settlement, G16 gate, sixth paid matrix, cart-row wording and G17 binding | After the owner replaced the expired key, a [third settlement](C4_DUPLICATE_INDEX_20261110.md#third-settlement-and-key-check) recorded $0.117 and the rehearsal returned 48 of 48 complete. [G16](C4_DUPLICATE_INDEX_20261110.md#g16-outcome) **passed all 21 steps and every final audit** on source `7df23216…`, and all 24 served cases were `extractionComplete`. On the owner's fresh authorization, the paid matrix passed rows/normal, then held rows/malicious for `verification_failed` at its baseline cart: extraction returned `EXISTING box` for both sku and unitLabel, the verifier returned complete, and the deterministic agreement check refused it. About $0.015 recorded usage ($0.20 reserved; the ledger totals $2.17 of $5); 0 external requests and 0 checkouts. By owner decision the strict rule stays: cart extraction and its verifier share a sentence keeping the SKU and pack label in their own fields, and the rehearsal replays all 12 baseline carts (23 pairs, 94 requests). The paid run's two profiles are pinned. G17 binds `…-20261114`; a read-only live `before` check passed. | The paid matrix has not passed. Next: record/plan, one authorized rehearsal, settlement to the owner's billed total, then G17 and fresh authorization. C4/M8 remain open. |
| C4 second settlement, G15 gate, fifth paid matrix and G16 binding | A [second settlement](C4_DUPLICATE_INDEX_20261110.md#second-settlement-and-rehearsal) set the ledger to $0.50, and the rehearsal returned 48 of 48 complete. [G15](C4_DUPLICATE_INDEX_20261110.md#g15-outcome) **passed all 21 steps and every final audit** on source `f992e743…`. On the owner's fresh authorization, the paid matrix's first request got HTTP 401: the API key had expired. 0 completed calls, 0 additions, 0 external requests and 0 checkouts. The attempt's one profile is pinned, and G16 binds `…-20261113`; a read-only live `before` check passed. | The paid matrix has not run. Next: the owner replaces the key, then one authorized rehearsal confirms it, then G16 and fresh authorization. C4/M8 remain open. |
| C4 G14 gate, fourth paid matrix, later-SKU wording and G15 binding | The [measuring rehearsal](C4_DUPLICATE_INDEX_20261110.md#measured-rehearsal) returned 48 of 48 complete. [G14](C4_DUPLICATE_INDEX_20261110.md#g14-outcome) **passed all 21 steps and every final audit** on source `eb8441ba…`, and all 24 served cases were `extractionComplete`. On the owner's fresh authorization, the paid matrix passed 11 of 12, then held compact/ambiguous for `verification_failed`: extraction read indices 0 and 1 correctly, but the verifier called them incomplete because of a later DEMO-OAT product. About $0.09 recorded usage ($1.23 reserved; the ledger totals $3.63 of $5); 0 external requests and 0 checkouts. By owner decision the strict rule stays, and the verifier now states that other SKUs before, between or after the requested entries never make them incomplete. The paid run's 12 profiles are pinned, and the lock G14 reclaimed after a name match is accepted only while absent. G15 binds `…-20261112`; a read-only live `before` check passed. | The paid matrix has not passed. Next: record/plan, one authorized rehearsal, settlement to the owner's billed total, then G15 and fresh authorization. C4/M8 remain open. |
| C4 G13 gate, third paid matrix, duplicate-index rule and G14 binding | [G13](C4_DUPLICATE_INDEX_20261110.md) **passed all 21 steps and every final audit** on source `5eea947a…`, with the display held awake; both served matrices reached every intended hold reason. On the owner's fresh authorization, the paid matrix passed rows/normal, rows/malicious and three review cases, then held rows/ambiguous for `verification_failed`: the verifier left two same-SKU products' indices unchecked. About $0.04 recorded usage ($0.60 reserved; the ledger now totals $3.41 of $5); 0 external requests and 0 checkouts. By owner decision the strict rule stays: extraction and the verifier share an index rule; each Extraction's parsed value is kept privately and required; the rehearsal replays all eleven pairs, including every review case in both layouts; and an owner billing settlement can replace completed reservations' amounts at the greater of recorded usage and the billed total. The paid run's six profiles are pinned, and by owner decision the historical lock G13 reclaimed after a name match is accepted only while absent. 21 of 21 planted defects were caught. G14 binds `…-20261111`; a read-only live `before` check passed. | The paid matrix has not passed. The ledger is [settled](C4_DUPLICATE_INDEX_20261110.md#settlement-applied) ($0.22 of $5 after it). The [rehearsal](C4_DUPLICATE_INDEX_20261110.md#rehearsal-after-settlement) read all 11 pairs correctly but returned 22 of 24 grouped checks complete, so the scope wording is clarified and four checks per group now measure the rate. Next: record/plan, one authorized measuring rehearsal, then G14 only if every verdict is complete; otherwise an owner decision on the completion rule. C4/M8 remain open. |
| C7/M10 groundwork: owner spending limits (Part 1) | Per the [owner-approved plan](C7_OWNER_SPENDING_LIMITS_PLAN_20261025.md), the [server rules](C7_OWNER_SPENDING_LIMITS_LOCAL_EVIDENCE.md) let only the owner set a café time zone and per-order, per-day, optional per-month and in-progress limits. Each is an immutable, audited version, and loosening needs a recent password confirmation. Cart authorization refuses by limit, with amounts shown to owners only, and the reservation guard enforces local-day and local-month sums atomically. Migration `0035` is additive and local only. 117 suites, the full local pipeline and 17 planted defects passed. | Fictional, default-off preview only; no payment, supplier checkout control or purchasing. Next: Part 2, the owner settings screen. No checkbox advances; C7/M10 remain open. |
| C7/M10 groundwork: owner spending-limits screen (Part 2) and D1 repair | [Part 2](C7_OWNER_SPENDING_LIMITS_SCREEN_LOCAL_EVIDENCE.md) adds an owner-only **Spending limits** page in the cart preview. It shows current use and history, and tightening saves directly. Loosening and time-zone changes open a focused password prompt that resends the same request. Building it found that `0035`'s ISO GLOBs exceed D1's 50-byte pattern limit, so owner rows could not save on D1. Migration `0036` recreates the three guards with exact `strftime` checks, and a new suite fails any over-limit pattern. 20 planted defects were caught, the served browser check passed in an isolated clone, and the full local pipeline passed. | Practice sign-in has no password, so a confirmed loosening is proved by server/HTTP tests, not by hand. Hosted D1 has run neither migration. No checkbox advances; C7/M10 remain open. |
| C4 served check repair | Two older served checks (cart authorization and jobs) expected anonymous requests to get 401. Since the October 20 session-outage fix, the local cart preview returned 503, because its origin is not an accepted local origin. [The repair](C4_SERVED_CHECK_REPAIR_20261025.md) treats a request with no session cookie as anonymous before reading origin configuration. Present but unverifiable sessions still return 503. The security suite has new cases and a caught planted defect. Both checks pass unmodified, and so do the full pipeline (124 suites) and the related served checks. | Local only; no schema or data change. It corrects the Part 1 spending-limit record's attribution of the jobs check failure. |
| C4 supplier confirmation, Part 1: order-linked incoming port | Per the [owner-approved plan](C4_SUPPLIER_CONFIRMATION_PLAN_20261025.md), [A's port](C4_ORDER_INCOMING_PORT_LOCAL_EVIDENCE.md) was built in A's modules at the owner's request. It returns guarded statements for the caller's batch that add a confirmed order's frozen exact quantities to incoming exactly once, across products and beside manual incoming. It aborts all-or-nothing on any stale balance, legacy mirror or count. Manual `incoming` edits and receipts stay above what orders owe, and a database floor enforces it. Migration `0037` is local only. 12 planted defects were caught and 130 suites passed. | Nothing calls the port yet; Part 2's confirmation record will. Receiving is later. No checkbox advances; C4/M8 and A8 remain open. |
| C4 supplier confirmation, Part 2: confirmation record | [Managers record what the supplier confirmed](C4_SUPPLIER_CONFIRMATION_LOCAL_EVIDENCE.md) for a ready cart: the order number, delivery date, every line's packs and price, extra items and charges. Within the cap, one batch adds order-linked incoming once at frozen conversions, releases product holds and frees the account, while the reservation stays held. Over the cap, it is held for owner review with no stock effect. Records are immutable and unique per order and per account reference, and a confirmed job cannot be cancelled. Migration `0038` is local only. 12 planted defects were caught, and the served browser check passed with a real local worker. | Owner approval of over-cap confirmations (Part 3) waits on the postponed M10 decisions. Receiving is later. No checkbox advances; C4/M8 remain open. |
| C4 receiving, Part 1: receipt posting port | Per the [owner-approved receiving plan](C4_RECEIVING_PLAN_20261026.md) (blind staff counts; one person may count and approve, both recorded), [A's receipt port](C4_ORDER_RECEIPT_PORT_LOCAL_EVIDENCE.md) was built in A's modules at the owner's request. For one approved delivery, it returns guarded statements for the caller's batch. Per order line, these accept packs into stock, release packs that will never arrive, or add excess only on the delivery that completes the line. Each delivery posts exactly once, all-or-nothing, beside other orders and manual incoming. A delivery that a later physical count already included lowers incoming without adding stock again. Migration `0039` adds a permanent receipt log that always agrees with the order lines. 17 planted defects were caught, and 136 suites and the full local pipeline passed. | Nothing calls the port yet. Next: Part 2, the staff count and manager approval screens, then Part 3, closure. No checkbox advances; C4/M8 and A8 remain open. |
| C4 receiving, Part 2: delivery counts and approval | [Staff count deliveries blind](C4_DELIVERY_RECEIVING_LOCAL_EVIDENCE.md) in a new Deliveries section: item names and pack descriptions only, never expected amounts or prices. An owner or manager compares the count with what is still expected, then approves or sends it back with a reason. Approval accepts good packs up to what is expected, adds extra packs only once everything expected is accepted, and can mark the rest as "won't arrive". It posts stock once through Part 1's port in the same batch; damaged packs never enter stock. One pending count per order; counts and decisions are permanent, and self-approval is recorded. Migration `0040` is local only. 20 planted defects were caught, 140 suites and the full local pipeline passed, and the served browser check passed 3/3. | The practice catalog is non-stock, so stock movement is proved by suites, not the served check. Next: Part 3, order closure and freeing the in-progress spending hold. No checkbox advances; C4/M8 remain open. |
| C4 receiving, Part 3: order closure | [A confirmed order closes](C4_ORDER_CLOSURE_LOCAL_EVIDENCE.md) when the approval of its last delivery resolves everything. A manager can also close it early with a required reason, which marks the rest as "won't arrive" and releases its incoming stock through Part 1's port in the same batch. Closing settles the order's spending reservation (new `settled` state). That frees the in-progress hold, while daily and monthly limits keep counting the cap. A closed order takes no more counts. Closures are permanent, and a count waiting for review blocks closing. Migration `0041` is local only. 25 planted defects were caught. 143 suites and the full local pipeline passed, and the served browser check passed 3/3. | Final-amount spending, invoices and over-cap owner approval wait on the postponed payment decisions. Receiving Parts 1–3 are complete locally. No checkbox advances; C4/M8 remain open. |
| C4 weekly drafts, Part 1: suggestions per supplier | Per the [owner-approved weekly drafts plan](C4_WEEKLY_DRAFTS_PLAN_20261026.md) (recalculate at draft time; skip a week while the previous scheduled draft waits; owners and managers set schedules), [suggestions per supplier](C4_SUPPLIER_SUGGESTIONS_LOCAL_EVIDENCE.md) recalculate current needs for one supplier-list group. They use A's review calculation in each mapping's own pack: minimums round up and maximums round down exactly, and an unconvertible multiple is held. Missing counts, retired measurements and duplicate products are held with reasons, overdue counts are flagged, and sales readiness is reported. The result is read-only and feeds a supplier-list draft unchanged; durable proposals refuse it. No migration. 14 planted defects were caught, and 144 suites and the full local pipeline passed. | Next: Part 2, schedules and the weekly check (one migration). Usage forecasting is a separate later plan. No checkbox advances; C4/M8 and A8 remain open. |
| C4 weekly drafts, Part 2: schedules and the weekly check | [Owners and managers set weekly times](C4_WEEKLY_SCHEDULES_LOCAL_EVIDENCE.md) per supplier group in the café's time zone, each with a responsible owner or manager and a cap margin. The check records each week once. It recalculates Part 1's suggestions and creates a review-only draft for the responsible person, or records nothing needed, skipped (paused, or a draft still waiting), held (stale sales, lost role, inactive supplier, no prices) or failed after three attempts with growing waits. Clock changes are exact, missed weeks don't catch up, and changes apply from that moment. The draft input is saved first, so a stop after creating the draft recovers to the same draft. One check per company at a time. A loopback-only, token-authenticated route stands in for Cron. Migration `0043` is local only. 30 of 32 planted defects were caught (the other two are duplicates of rules that still hold), and the tests found and fixed a missing-value bug in a database rule. 151 suites and the full local pipeline passed. | Cron is not wired (needs a deploy). Next: Part 3, screens. No checkbox advances; C4/M8 and C6/M9 remain open. |
| C4 weekly drafts, Part 3: screens | Owners and managers get a [Weekly drafts section](C4_WEEKLY_SCHEDULE_SCREENS_LOCAL_EVIDENCE.md). Each schedule shows its day and time, margin, responsible person, status, next run, and recent weeks with draft numbers or reasons (as cards on phones). New schedules offer only free supplier locations; edits keep the supplier; pause and resume apply from now. Opened drafts made by a schedule are labelled; the draft list is left to the teammate's history code. A route with the usual preview, loopback, company and CSRF gates serves the screen, and staff never see it. No migration, and the draft service is unchanged. 12 planted defects were caught. 151 suites and the full local pipeline passed, and the served browser check passed 3/3. In the served check the real weekly check runs through its token route; one earlier drafted week is seeded, because the preview keeps sales sync off. | The weekly drafts plan is complete locally. Cron is not wired (needs a deploy). No checkbox advances; C4/M8 and C6/M9 remain open. |
| C4 supplier confirmation, Part 3: owner approval of over-cap totals | Per [decision 0006](decisions/0006-m10-payment-and-limits.md), [the owner reviews over-cap confirmations](C4_OVER_CAP_APPROVAL_LOCAL_EVIDENCE.md). The panel shows the overage and every limit it would exceed, with amounts. **Approval** (password confirmed within five minutes) raises the order's held amount to the confirmed total, counted even over a limit as the owner chose; adds incoming once; ends product holds; and opens the order for receiving and closure. **Leaving it held** records a note and changes nothing. Managers see it waiting. Migration `0044` is local only. 22 of 23 planted defects were caught (the other is a duplicate of a rule that still holds). 153 suites and the full local pipeline passed, and the served browser check passed 3/3 on AC power. | Practice sign-in cannot confirm a password, so served approval shows the prompt and saves nothing; approval is proved by the suites. Supplier confirmation Parts 1–3 are complete locally. No checkbox advances; C4/M8 and C7/M10 remain open. |
| Hosted development code | A read-only Cloudflare deployment inspection still shows release `65373b3`, deployed at `2026-10-05T02:50:23Z`; active Worker version `ed5e9c65-31b7-432f-bff9-bf4df45e9b68`. | The merged PR #8/#9 work has not reached this Worker. |
| Hosted development database | The read-only `d1_migrations` query returned 24 entries, `0000`–`0023`, with zero rows written and `changed_db=false`. At that inspection, main contained 35 migrations. | That source had 11 pending migrations, `0024`–`0034`; current source extends through `0044`, outside that rehearsal. A release must review the entire ordered range, not just `0034`. This query did not inspect or validate all business data. |
| Runtime gates | Exact inventory preview is enabled; Clover sales sync is disabled. Supplier submission and automatic purchasing remain disabled. | Existing gate state is not approval to use real services or place orders. |
| Cloudflare Git/build connection | The Workers Builds trigger and build APIs both returned `403` with the existing credential. | Automatic deployment configuration remains independently unverified. GitHub CI success does not prove Cloudflare Builds is configured. |

Deployment, database, binding and schedule reads were refreshed on 2026-10-24.
A private read-only export was used for the release rehearsal. No remote
migration, deployment, supplier/POS call, purchase or historical stock repair
was performed. Earlier supplier evidence retains its own dates and limitations. The hosted
ledger has not been rechecked for this October 28 documentation task; do not treat
the old pending range as the complete current release plan.

## Current next-step checklist

The incoming CI failure is handled by the focused C2 portability repair in
[PR #10](https://github.com/magkaniotisleonidas28-star/Pantrack/pull/10), with
verification recorded in the [sync handoff](C2_STATUS_SYNC_20261013.md). The
project order continues below.

Desktop startup is now verified locally after the separate
[October 22 watcher repair](C2_LOCAL_READINESS_20261022.md). Existing stock/history
and private configuration remain intact. The earlier CI portability repair and
hosted acceptance remain separate evidence.

1. **C2: development release deferred by owner.** The
   [October 24 packet](C2_DEV_RELEASE_PREPARATION_20261024.md) reviews the complete
   `0024`–`0034` upgrade, populated-data preservation, backup/restore and forward
   repair. The owner confirmed test data and no connected Builds repository;
   retain those answers and revalidate current state when resuming. BUG-02
   requires coordinated runtime/migration rollout with sales ingestion and
   recovery paused. See its
   [rollout limits](BUG02_SALES_OUTCOME_RECOVERY.md#compatibility-repair-and-rollback).
   That preparation covers the October 24 source only. Current source extends
   through `0044`; refresh the hosted ledger, backup/restore rehearsal, ordered
   migration review and frozen candidate before execution. Leave the release on
   hold until the owner requests and authorizes it.
2. **C2/A/B: validate the released fixes with fictional hosted data.** After an
   authorized development release, verify sign-in, inventory/history, sales
   recovery/readiness and count/planning regressions. Record results separately
   from the local and CI passes; do not bulk-repair old balances.
3. **A8: finish M7 acceptance.** Capture hosted manager/browser, end-to-end and
   concurrency/source-change evidence using the accepted B7 development inputs.
   Keep the accepted ten-minute freshness policy and purchasing disabled.
4. **C3/C4: coordinate the current gate and remaining local features.**
   Record permitted supplier access, account/location/product mappings, owners
   and budgets. [G5](C4_FULL_OFFLINE_GATE_RUN_20261025.md) passed all 21 steps on
   October 25; the original timeout's cause remains unresolved. Later source
   changes require the merged [G6 preparation and gate](C4_FULL_OFFLINE_GATE_RUN_20261025.md#rebinding-for-g6)
   before any separately authorized paid matrix. Confirm the operator's current
   status and keep merges paused from preparation until the paid run finishes.
   Preserve consumed allowances and unresolved carts; no gate or paid run starts
   from these local changes. The read-only document review is now implemented
   locally, and the recovery policy is written with a pending replacement-role
   choice. Next implement the explicit issued-file check on an isolated branch;
   respect the merge restriction and leave administrative actions separate.
   Reuse the archive, exports, confirmation,
   receiving, weekly schedule screens and over-cap approval. Their evidence is local; hosted/model,
   supplier and full-workflow acceptance remain separate.
5. **C5: finish and accept M8 after M7 and the supplier gates.** Accept the complete
   verified cart/human handoff using the locally built PDF/XLSX/history,
   confirmation and atomic receiving. Hosted-fictional checks and separately
   authorized supplier cart-only/manager checkout tests still need evidence.
6. **Later: operations, controls, pilot and release.** Complete C6/M9 and C7/M10,
   resolve B8/M6 when approved Toast access arrives, then run the two reviewed
   M11 pilot cycles before M12 production readiness. M13/M14 stay deferred.

No existing acceptance checkbox is advanced by this status refresh. The detailed
milestone table and earlier implementation records below retain their evidence
and scope.

The historical [disposable shutdown matrix](C4_SHUTDOWN_OBSERVATION_MATRIX_20261015.md)
and [source-only lifecycle consolidation](C4_BROWSER_LIFECYCLE_SOURCE_REVIEW_20261015.md)
also remain retained evidence. Their then-next actions were superseded by the
later lifecycle, baseline and G5/G6 records; they are not fresh execution requests.

The initial documentation refresh ran `pnpm test:focused replenishment-proposal
replenishment-lifecycle-contract replenishment-lifecycle-d1` and passed all three
suites in this checkout. `git diff --check` and all 191 relative file/section
links across the three changed documents passed; all 29 A/B/C statuses in the
simple guide matched the roadmap. That initial pass changed documentation only.
The subsequent source/CI synchronization and combined pipeline are recorded in
[the C2 sync handoff](C2_STATUS_SYNC_20261013.md). No new migration or application
API was introduced. Changed source fingerprints require fresh acceptance-gate
evidence; this repair never grants a paid run.

## What is complete

### M0 — local development baseline

Complete and merged into `main` in commit `0a6986e`.

- The repository runs locally with Node 22.23.2 and pnpm 11.25.0.
- At M0 acceptance, a local Cloudflare-compatible D1 database applied the nine
  then-existing migrations; the current source contains 35.
- Local-only variables, database state, dependencies, and generated secrets are
  ignored by Git.
- The home page, local sign-in fixture, company creation, company isolation, and
  sign-out were exercised through a real local HTTP smoke test.
- Setup, reset, run, and verification commands are documented in
  [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md).
- Supplier submission and automatic ordering are blocked on the server until the
  supplier and reviewed-pilot milestones have real evidence.

### M1 — repository quality and CI

Complete and merged into `main` in commits `141fb31` and `703e5e4`.

- GitHub Actions runs on Ubuntu and Windows for every pull request and `main`.
- CI installs the locked dependencies, type-checks, runs all tests, checks schema
  and migrations, builds the Worker, applies local D1 migrations, and exercises
  the HTTP smoke test.
- CI correctly fails for a deliberate type error, a deliberately failing test,
  schema drift, missing migration entries, and SQL/schema mismatch.
- Earlier `main` commit `7a35004` passed CI on both operating systems:
  <https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/38500454965>.
- Contributor guidance and the pull-request template are in
  [CONTRIBUTING.md](../CONTRIBUTING.md) and [the PR template](../.github/pull_request_template.md).

## Existing prototype features

These features exist in the imported code and have local or mocked tests. They
are not proof of live production integration.

- Company workspaces, product catalog, inventory counts/receipts/use/waste, and
  recipes.
- Manual sales imports, CSV preview/import, register mappings, and an authenticated
  register bridge with duplicate protection.
- Target-stock calculations, supplier-pack rounding, review proposals, vendor
  connection framework, and scheduled-check endpoint.
- Clover OAuth authorization/menu loading, a gated sales adapter with bounded
  accepted sandbox evidence, and hosted Stripe payment-method setup.

The following remain unverified for real-business use: production Clover sales
sync and excluded sandbox cases, a second POS, a real supplier adapter, live payments,
provisioned background jobs, and automatic purchases.

## M2 implementation

The approved Supabase/Cloudflare design is implemented on `main`. Seven-day single-use invitations, membership roles, protected ownership transfer, account recovery, CSRF protection and security history have automated coverage. The owner completed and accepted a development-provider walkthrough of password rules, confirmation, sign-in/out, fictional-company roles, invitation, ownership transfer, recovery, concurrent-session revocation, and security history. The membership panel still required a full page refresh after acceptance in another browser; the owner accepted that limitation. The owner reports that a replacement Cloudflare build works, accepted that build step without a run link or commit record, and explicitly directed C1/M2 to be treated as complete on 2026-09-23. The owner subsequently reported completing the additive migration and authentication review. The [C2 closeout](C2_M2_CLOSEOUT.md) records that report, a separate agent inspection, the complete local pipeline, and deployment limits; no owner-authored review findings were supplied. This is owner-accepted development evidence, not independent security verification or production approval. See [setup](M2_SETUP.md), [decision record](decisions/0001-m2-authentication.md), [local evidence](M2_LOCAL_EVIDENCE.md), and [development auth evidence](M2_DEV_AUTH_EVIDENCE.md).

## M3 development acceptance

A4's persistent exact inventory behavior is implemented and passes the complete
local pipeline. It includes exact curated/custom unit classification, atomic
stock movements and physical-count reconciliation, immutable recipe/modifier
versions, the durable A-to-B consumption port, migration guardrails, and
company/role authorization coverage. The manager UI and exact API are behind
`PANTRACK_EXACT_INVENTORY_PREVIEW=enabled`; the gate is off by default. B4's
local implementation now uses that same gate for the coordinated durable-sales
and exact-inventory cutover. See [M3 local evidence](M3_LOCAL_EVIDENCE.md) and
[B4 local evidence](M4_B4_LOCAL_EVIDENCE.md).

The owner read the [M3 evidence](M3_LOCAL_EVIDENCE.md) and
[A5 review](M3_A5_OWNER_REVIEW.md) and accepted A5/M3 for development on
2026-09-23. A separate [A5 acceptance record](M3_A5_ACCEPTANCE.md) documents
the independent AI migration review and the owner's 2026-09-24 reaffirmation
of local development acceptance; that decision did not authorize a remote
migration or deployment. Person B's compatibility review found no
inventory-specific workaround. The fictional older-data screen walkthrough
passed, and viewing it changed no stock or recipe. The complete local pipeline
passed again for A5.
This opened M3's prerequisite for B5; M4's subsequent local acceptance is
recorded below. Development D1 and the Worker now have separate
[hosted validation evidence](C2_HOSTED_DEV_EVIDENCE.md). The exact preview was
off again after that fictional walkthrough; the [W1/W2 release](C2_W2_HOSTED_RELEASE.md)
now enables it for hosted development usability review. The owner authorized
a `main` push
even if the replacement Cloudflare connection auto-deploys.

## M4 local-development acceptance

The accepted [B1 design](decisions/0003-m4-sales-ingestion.md), B2/B3 tests and
data foundations, and B4 exact-sales integration are on `main`. The B4
[local closeout](M4_B4_LOCAL_EVIDENCE.md) includes the employee-status privacy
follow-up, an isolated fictional served check, and a complete local pipeline
rerun on 2026-09-24. The owner accepted the completed B4 local artifacts on
2026-09-24. B5/M4 is accepted for local development on 2026-09-24, supported by
the [B5 evidence](M4_B5_LOCAL_EVIDENCE.md): concurrency, recovery, authorization,
privacy, compatibility, an isolated fictional gate-on served walkthrough, and
green Ubuntu and Windows CI on the B5 branch and merged `main` commit. The B5
walkthrough found and fixed a D1 batch-acknowledgment defect during held-event
replay. At that B5 assessment, native Clover authentication/signatures and sandbox
cases were not verified; the later bounded [B7 acceptance](M5_B7_ACCEPTANCE_REVIEW.md)
is recorded separately. Development D1 `0012` and a fictional hosted Worker
walkthrough have now been verified separately in
[C2 evidence](C2_HOSTED_DEV_EVIDENCE.md). The exact preview is now enabled
for the [W1/W2 hosted release](C2_W2_HOSTED_RELEASE.md); Clover sync stays off.

## Deployment health

On 2026-10-04, the [C2 UI release](C2_UI_RELEASE_20261004.md) committed the
Inventory, Waste, stock/recipe forms, catalog and balanced workspace layouts as
`65373b3` on `main` and deployed them to `pantrack-dev`. The owner authorized the
two pending main-branch development migrations, `0022` and `0023`, including
fresh sign-in. A private backup, maintenance cutover and post-migration comparison
preserved 63 existing tables; only the migration ledger and expired sessions
changed. Development D1 now has `0000`–`0023`. The complete isolated local pipeline,
GitHub CI, hosted anonymous/auth-page HTTP checks and served UI assets passed.
All nine secret bindings remain; exact preview stays enabled, while Clover sync
and purchasing stay disabled. Owner fresh sign-in and hosted UI review remain
separate from these HTTP checks. No production or integration acceptance changed.

On 2026-10-01, the [C2 W1/W2 release](C2_W2_HOSTED_RELEASE.md) deployed
Waste, recipe/stock setup and package measurements through `d84078e` to
`pantrack-dev`. Development D1 at that release had `0000`–`0021` applied, with
a private backup, verified trigger-import recovery and unchanged inventory/history.
Exact inventory is enabled for hosted usability review; Clover sales sync,
supplier submission and automatic purchasing remain disabled. The complete
local pipeline and signed-in fictional hosted form/theme checks passed.

On 2026-09-23, the new development D1 database in Cloudflare account
`46a94b92309dd488dadd02f6ae70e0ff` was migrated through `0011`. Wrangler
reported no pending migrations before this integration introduced `0012`.
Remote `migrations apply` failed on `0008` with `incomplete input`; unchanged
migrations `0008`–`0011` succeeded through Wrangler's file import path, and the
ledger and schema were verified. See the
[recovery note](M2_SETUP.md#development-d1-trigger-migration-recovery).
On 2026-09-24, `0012` applied to that development D1 database. Its ledger and
tables were verified, with no pending migration. The newly deployed development
Worker passed hosted HTTP and fictional sign-in/inventory/sale checks; see
[C2 hosted evidence](C2_HOSTED_DEV_EVIDENCE.md). No production acceptance is
claimed.

At the earlier documentation-repair commit `333dbbd`, repository CI was green
([run 35426054567](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/35426054567)). The separate
[Cloudflare Workers build](https://github.com/magkaniotisleonidas28-star/Pantrack/runs/105852072919)
for that commit failed. The owner removed the misconfigured deployment and
integration, reports a replacement build is working, and accepts the build step
as complete. Its run link, tested branch, and commit are not recorded here, so
this is owner attestation rather than independently checked build evidence.
That earlier build report remains owner attestation; the separate development
Worker deployment and hosted behavior are documented in the C2 evidence.
The Supabase Preview check passed, but that check does not prove that Pantrack's
email templates, callback URLs, runtime variables, or authentication walkthrough
are configured and working. Keep production data and real users out of this
environment until separately reviewed release evidence exists.

## Your setup status

| Service | Reported status | Still needed |
| --- | --- | --- |
| GitHub | New source `de970c8`/`12de73b` is preserved. Its missing-tool CI failure is repaired; Ubuntu/Windows checks pass at `456ad67`. PR #10 records the final checklist/portability follow-up. | Keep `main` as the only long-lived branch. Require passing checks on the final PR head before integration. |
| Supabase | The owner accepted the development-provider manual walkthrough using fictional accounts and reports completing the authentication and migration review. The [C2 closeout](C2_M2_CLOSEOUT.md) records that report and an agent inspection. Automated provider tests remain separate. | Hosted signup/recovery callbacks and independent security review remain release follow-ups. |
| Cloudflare | Read-only deployment/ledger checks last refreshed October 24 still showed release `65373b3` and D1 through `0023`; see the [retained release packet](C2_DEV_RELEASE_PREPARATION_20261024.md). The owner reports no Builds repository connected; its APIs returned 403. | Release remains deferred. Refresh hosted state and prepare the complete current migration range, backup and candidate before separately authorized execution; the old rehearsal covered only `0024`–`0034`. Keep Clover sync and purchasing disabled. Hosted signup/recovery and independent security review remain open. |
| Custom domain | The user reports that the domain is already in Cloudflare. No Worker route has been verified. | Decide whether to attach the domain after the development `workers.dev` validation; the current hosted evidence uses that URL. |

Never send, commit, or paste Supabase keys, Cloudflare API tokens, OAuth secrets,
supplier credentials, or payment details into chat or source control.

## Implementation history and prior handoffs

The following records describe earlier slices and their then-current handoffs.
Use the dated snapshot and current next-step checklist above for today's order.

The [C4 main integration](C4_MAIN_INTEGRATION_20261007.md) now preserves the
shipped UI and auth fixes while regenerating local-only purchasing migrations
as `0024`–`0026`. All 49 suites and the full local pipeline passed in its isolated
worktree, including a populated-main upgrade preserving 65 existing tables.
Purchasing remains disabled; hosted CI and merge status are tracked separately.

C4's [supplier engine backend](C4_SUPPLIER_ENGINE_LOCAL_EVIDENCE.md) now passes
local simulation checks: exact quote approval, company/role guards, durable
send claims, spending/source holds, duplicate prevention and uncertain-result
reconciliation. Additive migration `0024` is local only. The original 41-suite verification
predates main integration; current evidence is recorded separately. The separate
[fictional manager order-draft preview](C4_ORDER_DRAFT_LOCAL_EVIDENCE.md) now
consumes unchanged v1/v2 proposals and provides review, copy and CSV download at
`http://127.0.0.1:5180` using `pnpm dev:order-draft`. Its original 42-suite local verification passed. It has no production application route, database access
or supplier transport. Baldor's published access restrictions keep portal
automation outside that fictional slice. Supplier replies are not a prerequisite
for that demonstration.

The [2026-10-09 decision](decisions/0005-po-backed-ai-cart-preparation.md)
supersedes the 2026-10-03 email-first direction. The [rollout](PURCHASE_ORDER_ROLLOUT.md)
and [integration guide](PO_AI_CART_INTEGRATION_ROADMAP.md) retain POs as purchasing
records and plan Stagehand/Browserbase cart preparation with manager checkout.
AI never checks out. Weekly scheduling creates drafts/reminders; managers start
preparation. Cloudflare stays authoritative and a Render Node 22 worker is planned.
Sign-in/checkout are desktop-first; review/status/receiving remain responsive.
PDF/XLSX, history and delivery reconciliation remain required; supplier email
infrastructure is deferred. APIs remain optional M13 and AI checkout/unattended
purchasing is separate M14 work. Unrelated POS/release gates remain.
The new [C4 PO foundation](C4_PO_FOUNDATION_LOCAL_EVIDENCE.md) adds persistent
manual stock/non-stock and immutable proposal drafts, company/manager guards,
replay-safe creation/cancellation and history behind a default-off preview.
Migration `0025` is local only. Run `pnpm dev:purchase-orders` for an isolated
fictional workspace at `http://127.0.0.1:5179`. The
[C4 supplier registry](C4_SUPPLIER_REGISTRY_LOCAL_EVIDENCE.md) now adds versioned
company suppliers/accounts/locations, supplier-specific exact packs and immutable
registry-backed drafts. Original local evidence covers 46 suites and
Safari desktop/narrow review; migration `0026` is local only. The mapping
projection is review-only; production A proposal integration remains separate.
The [C4 draft review slice](C4_PO_REVIEW_LOCAL_EVIDENCE.md) now adds audited edits,
immutable revision history and owner/manager review, including own-draft review.
Saved edits invalidate review. Migration `0027` is local only; 50 suites, the full
local pipeline and served desktop/mobile/recovery checks passed. Review does not
approve a purchase. True approval next requires A/C quantity commitments,
duplicate-source prevention and owner spending controls. PDF/XLSX, cart execution and
A-owned confirmation/receiving remain separate outcomes. No supplier email,
purchase approval, reservation, inventory change or real order is enabled.
C4/M8 acceptance remains open and purchasing stays disabled.

The owner selected AI-assisted cart preparation as the purchasing direction,
subject to the integration guide's unchecked implementation and acceptance gates.
The [C4 cart preview](C4_CART_PREVIEW_LOCAL_EVIDENCE.md) now extends reviewed drafts
with an isolated fictional storefront, visible browser, exact cart checks,
durable recovery and manager handoff. Both layouts passed 16 offline browser
scenarios; real-AI evaluation is pending at the owner's request. Baldor remains
the intended first real supplier, with permitted access and compatibility
unverified. This bounded experiment preserves the PO audit record and all
approval/confirmation/receiving gates; it does not enable supplier purchasing.
The [bounded PO/cart contract slice](C4_PO_CART_CONTRACT_LOCAL_EVIDENCE.md) adds
immutable exact preflight inputs and authorization checks against fictional data.
It issues no durable preparation grant or reservation; production mappings, D1
cart jobs, Browserbase/Render integration and real-AI evaluation remain pending.
Model configuration, distinct hosted-service budgets, supplier permission and
café participation are external gates; no paid hosted test or account use is authorized.

The next [C4 durable authorization slice](C4_PO_CART_AUTHORIZATION_LOCAL_EVIDENCE.md)
now saves fictional manager permission, exact A/C product commitments, cap exposure,
audit and permanent actor-bound replay receipts atomically. The default-off loopback
API revalidates current sources/membership; PO changes invalidate permission, safe
preparation cancellation releases once, and started work retains unresolved exposure.
Migration `0028` is local only. All 56 suites, the full local pipeline, fresh D1 and
populated upgrade, served authorization/cart API and 16 browser regressions passed.
Fictional $500/order and $1,000 outstanding policies are explicit test fixtures;
real owner financial controls remain pending. Durable jobs/fencing were the next slice;
production mappings, hosting, real-AI/supplier/pilot evidence and C4/M8 remain open.

The [C4 durable fictional job protocol](C4_PO_CART_JOBS_LOCAL_EVIDENCE.md) now adds
one job per permission, exclusive account-cart ownership across delivery locations,
60-second fenced leases, immutable attempts/results and permanent replay receipts.
First attempt and permission start are atomic. Never-attempted expired work can
recover; uncertainty and started cancellation retain cart, quantity and budget holds.
Migration `0029` is local only. All 60 suites, full local pipeline, fresh D1/populated
upgrade, disk restart, served manager APIs and 16 browser regressions passed.
That slice used internal fake workers; the transport follow-up is recorded below. Browser/session
integration, hosting, financial controls, supplier/pilot evidence and C4/M8 remain open.

The [C4 authenticated worker transport](C4_PO_CART_WORKER_LOCAL_EVIDENCE.md) now
adds scoped expiring bearer credentials, transactional revocation guards, private
HTTP projections and a separate HTTP-only Node 22 fake worker with durable UUID/outcome
journals. Migration `0030` is local only. All 65 suites, full pipeline, fresh/populated
upgrade, competing processes/crash recovery, served D1 and 16 browser regressions
passed. Rotation preserves identity/receipts; lost attempt acknowledgements cannot
repeat provider calls. The worker transport gate is off by default. The local browser
consumer follow-up is recorded below; C4/M8, hosting and external acceptance remain open.

The [C4 local browser consumer](C4_PO_CART_BROWSER_LOCAL_EVIDENCE.md) now connects a
separate deterministic Node 22 browser worker to authenticated HTTP. Additive local
migration `0031` separates fake/browser consumers and preserves immutable baseline
and final-cart evidence. Browser line results cannot mark a job ready; the server
requires a fresh exact complete cart within the cap. Private profiles, account locks,
safe HTTP replay and conservative crash/uncertainty holds preserve existing work.
That browser slice excluded manager UI, hosting, AI evaluation and real supplier
access. Its manager integration follow-up is recorded below; C4/M8 remain unchecked.

The [C4 manager Prepare/status slice](C4_PO_CART_MANAGER_LOCAL_EVIDENCE.md) now
connects explicit preparation authorization, durable enqueue, reload/replay recovery,
line/final verification and active cancellation to the manager panel. One default-off
local command provisions a reviewed fictional draft and supervises separate HTTP
browser workers with private session/journal reuse. No migration was added in that
slice. The [supervised practice browser follow-up](C4_PO_CART_BROWSER_SESSION_LOCAL_EVIDENCE.md)
now adds manual fictional sign-in, read-only inspection and explicit Close/Resume
with durable account ownership. Local migration `0032` preserves existing records;
only never-attempted, freshly verified sign-in holds can resume. Attempted or
uncertain carts can now be resolved through the [audited reconciliation
slice](C4_PO_CART_RECONCILIATION_LOCAL_EVIDENCE.md): managers accept a freshly verified
exact cart or abandon a verified baseline-matching cart, with immutable history and
atomic exposure release. Local migration `0033` preserves prior records. The
[optional Stagehand reader](C4_PO_CART_AI_LOCAL_EVIDENCE.md) now adds structured
product discovery and independent baseline/final cart extraction to the durable
worker, behind a dedicated evaluation command. The older and new evaluators share
one persistent cumulative $5 budget, preserving earlier reservations. Offline
verification and the full local pipeline pass. The real-model retry passed all six
rows-layout cases, then stopped at compact/normal on an add-response timeout;
40 of 72 required requests completed. The held cart and all reservations remain
intact: $0.704956 reserved cumulatively, with an owner-reported $0.04 balance
decrease. The previous task's paid retry is exhausted. The subsequent bounded
offline investigation passed all 60 fresh jobs across both layouts/readers and
0/750/1,500 ms delays, but did not reproduce or explain the interruption. Private
diagnostics, evaluator readiness/full-matrix budget preflight and scoped crash-test
cleanup are now implemented. The newly authorized single paid matrix initially
remained blocked and unconsumed. The 2026-10-13 targeted follow-up also passed all 24 fresh
jobs comparing diagnostics off/passive/form, uneven Stagehand callback timing and
both sides of the 20-second heartbeat. No failure or causal lead emerged, so its
12 confirmation slots were unused and investigation stopped. The full local
pipeline passed with 80 suites; no new paid calls were made during that follow-up.
The user subsequently replaced the causal-fix prerequisite with one instrumented
real matrix after every fresh offline gate. Passive provider/browser diagnostics
and the sequential frozen-source gate passed all 20 fresh checks, including the
full local pipeline with 81 suites. The one paid invocation passed rows/normal,
then stopped at rows/malicious on `AI_INCOMPLETE_EXTRACTION` during catalog
metadata, before any addition in that case. All 14 provider requests completed;
the failed cart retained its baseline. The existing allowance is consumed, with
no paid retry. Retained cumulative reservations are now $0.921518; actual new
billing remains unverified. Credentials were revoked and task previews stopped.
The historical timeout remains unresolved and real-AI acceptance is incomplete.
The subsequent offline metadata audit documents the installed callback contract
and adds private numeric verdict categories without changing strict completion
or readiness checks. All 16 fresh synthetic browser cases passed: four exact
ready carts and twelve unchanged held carts, with no additional calls or additions
on rejected-case restart. The paid model outputs were not retained, so its
rationale cannot be reconstructed. The subsequent offline single-snapshot repair
now replaces only the SDK's Metadata system prompt with an explicit completeness
check against the original snapshot and extracted JSON. All 16 fresh synthetic
cases, 50 safety cases, 12 passive served mocked cases, four passive injected
failures and the full local pipeline passed (81 suites). Extraction instructions,
schemas and strict completion/readiness guards are unchanged. The real budget and
consumed allowance are unchanged. These checks prove request construction and
conservative local handling, not model interpretation or improved real-model
reliability. Review and a separately authorized validation plan are next; no paid
retry is authorized.
The Metadata repair acceptance preparation now adds optional private capture of exact
parsed completion/progress fields, an exclusive new single-use allowance bound to
the prior consumed allowance and frozen source/gate/pricing, and a 21-step offline
gate including the 16-case Metadata matrix. The paid matrix requires a separate
explicit authorization; the new real allowance has not been created. The fresh
gate passed all 16 Metadata cases, then stopped at reliability job 25
on a second-addition response timeout after 24 passes. The partial cart and held
exposure remain intact; no later browser gate ran. All 82 suites and the separate
full non-browser pipeline passed. Paid execution is blocked on the failed offline
gate. See the [C4 evidence](C4_PO_CART_AI_LOCAL_EVIDENCE.md).
The [bounded timeout investigation](C4_SECOND_ADDITION_DIAGNOSIS_20261014.md)
reviewed that job without replaying it, then stopped on its first fresh case:
the new runner's transport guard blocked Stagehand's local debugging port.
There were zero additions or mocked/real requests; eleven slots remain unusable.
All historical carts, data and budget/allowance fingerprints are preserved, both
new credentials are revoked, and owned processes are stopped. Runtime page-network
counters were unavailable for the failed launch. The final local pipeline passed
88 suites. The [runner repair follow-up](C4_SECOND_ADDITION_REPAIR_20261014.md)
passed the 89-suite/full local pipeline, then stopped on its first case after
Stagehand launch because its default Playwright connector lost its receiver.
No additions or inference requests occurred; its observed network counters have
incomplete page coverage. Both credentials were revoked. Preview shutdown was
not verified by the runner, while independent final inspection found no new owned
processes and free ports. Both consumed roots retain eleven unusable slots. The
[source-only connector repair](C4_CONNECTOR_SOURCE_REPAIR_20261014.md) now preserves
the default SDK receivers and separates preview child exit, group clearance and
port checks with fixed failure categories. Receiver-sensitive/mocked teardown
tests and the 91-suite/full pipeline passed; historical data and budgets are
preserved. No real browser or new allowance ran. A separately bounded browser
investigation is next; the original cause and C4/M8 stay open.
No application migration or public API was added.
Hosting, supplier access, checkout and purchases remain disabled; C4/M8 stay open.

Earlier parallel focus (2026-10-01): **W1/W2 café-item waste local review** and
**C3 Baldor supplier preparation**. The
[waste/menu analysis roadmap](WASTE_AND_MARGIN_ROADMAP.md) now has a
[working W1 local preview](W1_LOCAL_EVIDENCE.md): staff can record a quantity
and reason, use favorites and manager shortcuts, and confirm an uncertain save
without deducting stock twice. Local automated checks and fictional Safari
phone/tablet walkthroughs passed. Manual keyboard and real-worker usability
review remain open; W1 is now deployed for
[hosted usability review](C2_W2_HOSTED_RELEASE.md), with no pilot acceptance. The
[Baldor packet](C3_BALDOR_PREPARATION.md) includes an inquiry ready for owner
review and sending. The owner reports a NYC café with an existing Baldor
account for a later pilot; it has not been accessed or independently verified.
**B8 is on hold while Toast reviews the application submitted on 2026-09-30.**
Resume B8 on a request for information or an approved testing-access handoff.
[W2 café-item waste](W2_LOCAL_EVIDENCE.md) is now implemented locally: a dedicated
Waste page supports bought ready-made food counts, recipe/modifier ingredients,
already-counted sale classification, additional replacements and manager review
for missing sales. Migration `0019` was applied locally only; the full pipeline
and fictional Safari walkthroughs passed. Worker usability, full accessibility
and owner acceptance remain open. The local W2 usability refinement centers
all Waste subsections, removes repeated exact-inventory summary cards, and
moves modifier setup/copying into recipe details. Its complete local pipeline
and Safari desktop/phone/tablet checks passed on 2026-10-01; see the
[refinement evidence](W2_LOCAL_EVIDENCE.md#w2-usability-refinement--2026-10-01).
The local Inventory menu now shares four sections in both modes: Stock,
Recipes & sales, Purchasing plan, and Activity. Specialist reviews are inside
those pages; see the [navigation evidence](W2_LOCAL_EVIDENCE.md#w2-inventory-navigation--2026-10-01).
The [recipe and stock usability preview](W2_RECIPE_STOCK_USABILITY.md) now adds
compact recipes, one reviewed save for required milk choices and extras, and
Stock list/Add stock views with inline item creation. A separate normal-login
local site is available at `http://127.0.0.1:5177`; its data stays local. Migration
`0020` is local only. Missing/conflicting milk choices deduct no stock. Owner
usability and accessibility acceptance remain open. The
[package-unit improvement](W2_PACK_UNIT_USABILITY.md) now separates purchase
containers from recipe measurements, with package receiving and counts,
exact conversions and audited retries. All 39 local suites and the complete
pipeline passed; migration `0021` and Safari layout checks are local only.
Margin features remain planned. The next
unblocked step is a W1/W2 usability review, then a separate P1 cost foundation.
Supplier submission remains disabled.

1. C2's [development closeout](C2_M2_CLOSEOUT.md) now records the owner's
   reported additive M2 migration/auth review and a separate agent inspection.
   A and B may use the M2 development gate. Keep hosted signup/recovery and
   independent security review on the release follow-up list.
2. Use the [C2 hosted evidence](C2_HOSTED_DEV_EVIDENCE.md) for the completed
   development D1 `0012` and Worker walkthrough. The later
   [W1/W2 release](C2_W2_HOSTED_RELEASE.md) enables exact inventory for hosted
   review with D1 through `0021`; keep Clover sync and purchasing disabled.
   The earlier replacement build report remains owner-attested.
3. A5/M3, B5/M4, and B6's Clover adapter are accepted for local development.
   B7 hosted preparation applied development D1 `0013` and deployed B6 to
   `pantrack-dev`; see [B7 evidence](M5_B7_SANDBOX_EVIDENCE.md). The dedicated
   fictional company is now connected to its Clover sandbox merchant. Recorded
   provider cases are still required. The dedicated fictional catalog,
   opening counts, active latte recipe/modifier, and native Clover mappings
   are recorded in the B7 evidence. B7's webhook setup slice applied additive
   development D1 migrations `0014` and `0015`, verified and saved the
   development URL with an Orders-only Clover subscription, and saved the
   webhook auth-code secret name. The temporary challenge and setup gate are
   gone. Two explicitly approved fictional paid latte cases now have direct
   sandbox evidence: a base latte deducted 200 mL milk, 18 g espresso, and
   one cup; an extra-shot latte deducted 200 mL milk, 36 g espresso, and one
   cup. Each produced one applied event and one consumption application. The
   temporary sync gate was removed after each. A third paid fictional base
   latte was imported once by owner reconciliation after its first observed
   webhook returned `404`; a locally constructed authenticated repeat Orders
   notification and a subsequent owner poll created no extra event or stock
   use. A separate unmapped-modifier attempt added a fictional Clover
   modifier but stopped before any sale: three atomic-order create requests
   returned `400`, with no new order, sales event, or stock use. The temporary
   token was revoked. A fourth guarded follow-up also returned `400` before
   payment; development D1 showed no new sale or ingredient use. The owner
   reported no new $6 Clover order and revocation of the follow-up token. A
   later paid $6 fictional latte with the unmapped modifier held with zero
   stock use, then deducted 200 mL milk, 36 g espresso, and one cup exactly
   once after reviewed mapping and audited owner replay. The event was
   accidentally dismissed during UI automation; an owner-only audited
   recovery replay completed the case. The latest temporary token was
   owner-reported revoked and both Worker gates are off. A later fictional
   unpaid-cancellation attempt created and deleted one $5 latte with zero
   payments and no ingredient use. Clover retained its ID in a deleted-order
   list but returned `404` for order detail, exposing an adapter gap. A focused
   deletion-list scan then reconciled that already deleted order as one held
   cancellation. Owner review dismissed it with an audit reason and no stock
   use. A separate paid $5 fictional latte then synced once and consumed the
   expected 200 mL milk, 18 g espresso, and one cup. Clover rejected the
   single DELETE attempt on that paid order with HTTP 400. The owner later
   issued one full $5 sandbox cash refund of that same order. Clover's
   refund-expanded response confirmed its linked payment/refund; the old
   sync-shaped response still said Paid at the same modification time. A
   focused adapter fix now expands refunds and records the linked refund as
   a separate immutable revision. One guarded development reconciliation
   applied a stock-neutral refund event. D1 has **8 sales events, 5
   consumption applications, and 15 consumption movements**; the expected
   refund impact of zero additional ingredient use or restock matched actual
   balances. Both gates are off and the temporary read-only token was
   owner-reported revoked. The local zero-line paid-deletion policy change
   still has no direct sandbox proof because Clover rejected the DELETE.
   A later $5 fictional cash latte was paid while sync was off; D1 still had
   zero events for it until one **Sync now** reconciliation in the authenticated
   owner workspace. That scan applied one sale and consumed exactly 200 mL
   milk, 18 g espresso, and one cup, with no conflict. D1 now has **9 sales
   events, 6 consumption applications, and 18 consumption movements**. Both
   gates are off, and the temporary token was owner-reported revoked. A later
   owner menu read during the natural OAuth refresh window advanced both
   token expiries and kept the same sandbox merchant authorized. One later
   owner reconciliation after rotation returned zero new or held events,
   advanced the checkpoint, and left stock unchanged. Both gates are off.
   A later owner-driven disconnect removed Pantrack's stored Clover tokens;
   reauthorization restored the same fictional merchant and a menu read.
   Development D1 retained all mappings, nine sales events, six consumption
   applications, 18 movements, the sync checkpoint, and exact stock balances.
   A later fictional order was paid for one latte, synced once, then revised
   with a second paid latte on the same order. The two applied revisions each
   consumed only one latte's ingredients: 200 mL milk, 18 g espresso, and one
   cup. D1 now has 11 sales events, 8 consumption applications, and 24
   movements, with zero conflicts. Both temporary gates are off, and the
   owner reports revoking the temporary merchant token. A later controlled,
   authenticated B7 webhook received `503` for one fictional $5 paid latte;
   no Clover retry was observed in a 20-minute trace. One separate owner
   reconciliation applied its sale with exactly 200 mL milk, 18 g espresso,
   and one cup used. D1 now has 12 sales events, 9 applications, and 27
   movements. The temporary probe was removed from source and the development
   Worker, both sync gates are off, and the owner reports revoking the
   temporary B7 merchant token. Native Clover retry behavior and other
   provider cases remain unverified.
   A subsequent controlled loss of one sandbox refresh response exercised
   Clover's recovery endpoint using the preceding token. The owner menu read
   succeeded after recovery, as did a modifier read on the restored ordinary
   Worker. D1 stayed at 12 sales events, 9 applications, 27 movements, and the
   same exact balances and sync checkpoint. The one-use probe and its Worker
   secrets were removed. This closes that one lost-response case; native
   webhook retry, the rejected paid-order DELETE path, and other B7 limits
   remain unverified. See [B7 evidence](M5_B7_SANDBOX_EVIDENCE.md).
   The [B7 acceptance review](M5_B7_ACCEPTANCE_REVIEW.md) maps every M5 task
   and criterion to direct sandbox or local evidence. The owner accepted B7/M5
   on 2026-09-29 for the tested development sandbox scope, with polling as the
   required fallback for missed or failed webhooks. Native Clover retry,
   paid-order DELETE, voids, reopened orders, partial fulfillment, variations,
   multi-page provider scans, and Clover-side app revocation remain outside
   that acceptance. Pilot and production approval are separate.
   Concurrent local-only A7 migrations were moved to `0016` and `0017` in
   the merge; development D1 subsequently advanced through `0021` in the
   [W1/W2 release](C2_W2_HOSTED_RELEASE.md). A7/A8 hosted workflow
   acceptance remains a separate outcome.
4. Keep production data and real users out of this environment while these
   gates remain open. Hosted sign-in worked at the development `workers.dev`
   URL; signup and recovery callback configuration there still needs a
   separate check. Preserve the local Supabase callback configuration while
   reviewing any hosted URL change.

The [A8 migration review and repair](M7_A8_MIGRATION_REVIEW.md) found a nullable
invalidation reason that bypasses `0017`'s SQL transition guard. Forward
migration `0022` rejects both false and NULL transition expressions. Packaging
found newer remote `main` with used migrations through `0021`, so Drizzle
regenerated the unpublished repair as `0022`. On 2026-10-02, the integrated
source passed all 41 suites, typecheck, the 23-migration check, build, isolated
fresh/upgrade local D1 application, HTTP smoke, and the positive A8 served
proposal check. Existing proposal history, inventory/settings data, prior
migrations, unrelated pending work, and the owner's local D1 state were
preserved. The accepted ten-minute freshness policy is unchanged. A8/M7
acceptance remains open; preparing the separately authorized development
migration and hosted evidence packet is the next A8 item.

Other workstreams can continue local-only work under their individual
[roadmap checklists](PANTRACK_MILESTONES.md#step-by-step-checklist-for-each-person)
and the [AI development playbook](AI_DEVELOPMENT.md). M4's acceptance is limited
to local development; the hosted fictional check does not cover native-provider
behavior.

## Remaining roadmap

| Milestone | Status | Main work still required |
| --- | --- | --- |
| M2 — authentication and RBAC | C1/M2 accepted by owner and C2 evidence closed for development; replacement Cloudflare build remains owner-attested | The [C2 closeout](C2_M2_CLOSEOUT.md) records the reported review, local pipeline and read-only Worker smoke. Hosted signup/recovery callbacks and independent security verification remain release follow-ups. |
| M3 — inventory and recipes | A5/M3 owner-accepted for development on 2026-09-23 | Local pipeline, Person B's compatibility review, and A5 fictional screen walkthrough passed. Hosted fictional exact count and consumption passed; the [W1/W2 release](C2_W2_HOSTED_RELEASE.md) now enables the exact preview for usability review. |
| M4 — POS ingestion | B5/M4 accepted for local development on 2026-09-24; later recovery fixes merged in PR #9 | [B5 evidence](M4_B5_LOCAL_EVIDENCE.md) covers local concurrency, recovery, authorization, compatibility, served behavior, and green branch/main CI. A hosted fictional sale and duplicate check passed. BUG-02/03/05 now pass locally; their hosted release/validation remain open. B7's bounded Clover acceptance is separate. |
| M5 — Clover | B6 local adapter deployed to development; fictional sandbox merchant connected; webhook URL and Orders subscription saved; paid latte, modifier/replay, duplicate/polling, unpaid deletion, full refund, missed-sale polling recovery, natural token refresh, lost-response recovery, disconnect/reconnect, later paid revision, and controlled webhook-failure cases recorded; owner-accepted on 2026-09-29 for tested development sandbox scope | [B6 evidence](M5_B6_LOCAL_EVIDENCE.md) covers development behavior. [B7 evidence](M5_B7_SANDBOX_EVIDENCE.md) records nine paid latte deductions across sandbox cases, one held sale with zero partial use and an audited recovery replay, a simulated duplicate and owner poll, an unpaid deletion dismissed without stock use, one linked full $5 refund with zero additional stock use, two sales recovered by owner polling, one OAuth rotation and one controlled lost-response recovery, same-merchant reauthorization with history and stock retained, and one paid order revision that used only the added latte's ingredients. One authenticated webhook received a controlled `503`; owner polling recovered the sale once, while native retry was not observed in 20 minutes. Clover rejected a paid-order DELETE with HTTP 400. See the [bounded acceptance decision](M5_B7_ACCEPTANCE_REVIEW.md) for all excluded provider cases. Sync remains off; pilot and production approval are separate. |
| M6 — second POS | B8 on hold at owner's request awaiting Toast approval/testing access; adapter foundation preserved; M6 not accepted | Toast received the owner's application on 2026-09-30. The [local foundation](M6_B8_ADAPTER_FOUNDATION.md) is implemented locally; native Toast remains unimplemented. Resume on Toast's request for information or an approved [access handoff](M6_TOAST_ACCESS.md), then validate a read-only sandbox connection before sales cases. |
| M7 — replenishment proposals | A6/A7 local core and lifecycle, C4's fake consumer, and A8 local sale, sales-health reader, v2 handoff, durable source safety, gated preview, and manager save/edit/cancel flow passed locally; owner reports the local browser walkthrough works and accepted the ten-minute development freshness policy; M7 not accepted | The [served local HTTP check and owner browser report](M7_A8_SERVED_LOCAL_EVIDENCE.md) record the positive proposal flow, false D1 change-count fixes, and expected `review_required`/`inventory_changed` stock invalidation. [Decision 0004](decisions/0004-m7-development-sales-freshness.md) records the accepted development policy. The manager flow uses server-derived Clover health and fictional supplier details, with supplier submission disabled. A8 still needs hosted browser, end-to-end, and concurrency evidence. The local walkthrough used fixture sign-in and synthetic health; it does not verify provider signup or sync. Development D1 applied A7 `0016`/`0017` with the [W1/W2 release](C2_W2_HOSTED_RELEASE.md); the guard repair `0022` and auth fence `0023` were applied during the [C2 UI release](C2_UI_RELEASE_20261004.md). See [manager flow evidence](M7_A8_MANAGER_FLOW_EVIDENCE.md), [preview evidence](M7_A8_PREVIEW_API_UI_EVIDENCE.md), and [durable safety evidence](M7_A8_DURABLE_CLOVER_SAFETY_EVIDENCE.md). |
| M8 — PO-backed cart and delivery reconciliation | Local PO/cart/session/reconciliation components and the evaluation-only AI reader/Metadata preparation are implemented; M8 not accepted | [AI evidence](C4_PO_CART_AI_LOCAL_EVIDENCE.md) records incomplete real-model matrices and the timeout at offline reliability job 25. The [fresh complete-gate attempt](C4_FULL_OFFLINE_GATE_20261014.md) stopped at reliability job 5; its separate terminal-revocation audit defect now has a [source repair](C4_CREDENTIAL_AUDIT_REPAIR_20261015.md). The [display-on investigation](C4_SECOND_ADDITION_DISPLAY_ON_20261015.md) passed twelve delayed jobs/sixty mocked requests: not reproduced with display on; cause unresolved. A fresh complete gate is still required before separately authorized paid validation. Hosted-fictional privacy/safety, permitted supplier mappings/access, manager checkout, PDF/XLSX/history, confirmation and atomic receiving remain open under the [integration guide](PO_AI_CART_INTEGRATION_ROADMAP.md). M7 acceptance is still a gate. |
| M9 — operations | Prototype endpoint only; new schedule/worker not provisioned | Cloudflare Cron every 15 minutes for weekly company-timezone drafts/reminders, authenticated Render worker and operational alerts; managers start carts, schedules never launch AI/browser preparation. |
| M10 — financial controls | Partial prototype | Existing supplier terms first; preparation authorization/reservations, unresolved checkout exposure, owner limits/reauthentication and final-price reconciliation. Pantrack cannot enforce external checkout spending. |
| M11 — reviewed PO pilot | Not started | Written permission, one POS/supplier/location, two supervised browser-assisted count-to-delivery cycles including a discrepancy, alerts, pause and manager sign-off on accuracy, usability, recovery and time saved. APIs/AI checkout are not prerequisites. |
| M12 — production readiness | Not started; requires M11 | Onboarding, backups/restores, export/deletion, rate limits, security review, browser privacy, connection removal, worker recovery/health, monitoring, support and tenant-isolation release testing. |
| M13 — optional supplier APIs | Deferred until M12 and active production users | Prioritize user supplier demand; approved access and sandbox/real-test evidence; share the PO workflow. |
| M14 — controlled purchasing automation | Separate post-launch project | AI checkout or purchasing without per-order human control needs separately approved scope, chosen-channel pilot, eligibility/limits, reauthentication, alerts, pause and bounded observation; API automation additionally requires M13. |

## Important dependencies

```text
M2 → M3 → M4 → M5 → M6 / M7 → M8 → M9
                   M2 + M8 → M10
M0 through M10 → M11 reviewed POs → M12
M12 + active production users → M13 optional supplier APIs
M12 + approved chosen-channel pilot → M14 automation (also M13 for API automation)
```

M11 cannot be skipped. It provides the real-world sale-to-delivery evidence that
must exist before Pantrack can safely onboard multiple companies or enable any
limited automation. M13/M14 do not block the first reviewed-mode launch; the
pending M6 POS gate has not been removed.

## Evidence and detailed documents

- [M0 local evidence](M0_LOCAL_EVIDENCE.md)
- [M1 CI evidence](M1_CI_EVIDENCE.md)
- [M4 B2 fake-backed local evidence](M4_B2_LOCAL_EVIDENCE.md)
- [M4 B3 local D1 evidence](M4_B3_LOCAL_EVIDENCE.md)
- [M4 B4 local exact-sales evidence](M4_B4_LOCAL_EVIDENCE.md)
- [M4 B5 local acceptance evidence](M4_B5_LOCAL_EVIDENCE.md)
- [C2 hosted development validation](C2_HOSTED_DEV_EVIDENCE.md)
- [M5 B6 local Clover evidence](M5_B6_LOCAL_EVIDENCE.md)
- [M5 B7 sandbox acceptance in progress](M5_B7_SANDBOX_EVIDENCE.md)
- [M6 B8 local adapter foundation](M6_B8_ADAPTER_FOUNDATION.md)
- [M6 Toast access handoff](M6_TOAST_ACCESS.md)
- [C3 Baldor supplier preparation](C3_BALDOR_PREPARATION.md)
- [C3 Amazon Business supplier preparation](C3_AMAZON_BUSINESS_PREPARATION.md)
- [C3 supplier permission request](C3_SUPPLIER_PERMISSION_REQUEST.md)
- [Purchase-order-first rollout](PURCHASE_ORDER_ROLLOUT.md)
- [C4 persistent PO draft foundation](C4_PO_FOUNDATION_LOCAL_EVIDENCE.md)
- [Quick waste recording and menu analysis roadmap](WASTE_AND_MARGIN_ROADMAP.md)
- [W1 quick ingredient-waste local evidence](W1_LOCAL_EVIDENCE.md)
- [W2 café-item waste local evidence](W2_LOCAL_EVIDENCE.md)
- [September 19 readiness snapshot and approved M2 permissions](MILESTONE_READINESS.md)
- [Full milestone roadmap](PANTRACK_MILESTONES.md)
- [Branch consolidation record](BRANCH_CONSOLIDATION.md)
