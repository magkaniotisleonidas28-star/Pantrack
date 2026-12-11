# Supplier invoices R4h: add to stock from an invoice — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/r4h-invoice-stock`. Step R4h of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices), the owner's
addition on 2026-12-10. **No migration.** The owner approved the screen in a
live local preview on 2026-12-10. Local evidence only: no hosted site or data
was touched, and nothing was deployed.

## What changed

- **Where.** A confirmed invoice now has an **Add to stock** box under its
  lines, for managers and the owner, where stock is counted
  (`PANTRACK_EXACT_INVENTORY_PREVIEW`). Staff see the invoice as before,
  without the box, and the server refuses them.
- **What it offers.** Each product on the confirmed lines that is counted in
  stock, in the order the lines name it; several lines of one product are one
  entry. Products not counted in stock, unmatched lines, "not stock" lines and
  removed products are left out. Each entry is one of:
  - **ready**: the lines come to a whole number of buying units (as R4d
    converts them), filled in and ticked;
  - **Added · 6 gallons**: added from this invoice;
  - **Already recorded that day**: a delivery of it was recorded that day in
    the café's time zone, so it isn't counted twice;
  - **Counted since: already in stock**: a count after the delivery time
    already includes it;
  - **Units unclear: add it in Stock**: the lines don't come to whole buying
    units. Pantrack doesn't guess.
- **Checking.** The person can change an amount (whole units, 1 to 10,000) or
  untick a product, then press **Add 3 to stock**. Nothing is saved before that.
- **How it's saved.** Each product is a normal delivery, the same as the Stock
  page's whole-package entry, with the note "From the <supplier> invoice" and
  the person's name. It's dated **noon on the invoice's day** in the café's time
  zone, or now when that day is today. An invoice dated after today offers
  nothing until its day. A product that keeps for N days gets its use-by date
  worked out from that time (R3b); to use the date printed on the package,
  add the delivery from Stock instead.
- **Nothing twice.** Each product's delivery has a reference made from the
  café, invoice and product, kept with the stock receipts. A retry, a second
  tab, or a different amount later adds nothing. If two people add at the same
  moment, one delivery is saved and the other person is told "Stock changed
  while adding. Check the list again.", after which the list shows it added.
- **All or nothing per press.** If any ticked product is no longer ready (for
  example, someone counted it), nothing is added and the person checks the list
  again. If stock changes partway through, the products already added show as
  added.
- **"gal" is a gallon.** R4d's unit matching now treats a line unit naming the
  same measure as the product's buying unit as that unit: "6 gal" of milk bought
  by the "gallon" is 6 gallons, and "qt" is a quart. Before, such lines were
  "units unclear" and their price wasn't checked. Lines in other measures are
  converted as before.

## Schema and contracts

- **No migration.** The roadmap had "likely yes". The existing stock receipts
  (`inventory_setup_operations`) and delivery events already make each
  reference single-use, so no new table was needed.
- **Invoice detail** (`GET /api/invoices?view=detail`) gains an optional
  `stock` field (`InvoiceStockOffer`), sent only for managers and the owner, on
  a confirmed invoice, where stock is counted, with at least one product.
- **New action** `POST /api/invoices` `{action: "stock", invoiceId, items:
  [{productId, packages}], timeZone}`. Managers and the owner only (the route's
  `operate` level, audited like other invoice changes). It answers with the
  updated detail. Refusals: not confirmed or no lines (409), stock not counted
  here (404), any product not ready (409), a bad request (400).
- **Files:** [`d1-invoice-stock.ts`](../src/lib/d1-invoice-stock.ts) (new),
  [`invoice-stock.tsx`](../src/components/workspace/invoice-stock.tsx) (new), and
  changes to the invoice lines service, route, contract, comparison, the
  confirmed invoice view and the invoices stylesheet (existing colours and
  sizes only).

**Compatibility and rollback.** Hosted sites have invoices and exact stock off,
so nothing changes there. Deliveries added from an invoice are ordinary
deliveries: rolling back the code leaves them as they are, and the box simply
disappears.

## Verification

| Check | Result |
| --- | --- |
| `node tests/supplier-invoice-stock.mjs` (new) | Passed |
| `supplier-invoice-costs` (with the new unit checks), `-lines`, `-reading` | Passed |
| Deliberate breakages | 20 of 20 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (225 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

The test ([`tests/supplier-invoice-stock.mjs`](../tests/supplier-invoice-stock.mjs))
runs the invoices route for real on a database with every migration, counting
days from the real today. It covers:

- Nothing offered or added before confirming, or where stock isn't counted.
- The offer for an invoice with milk on two lines ("case" and "cs"), oat milk
  in single cartons, beans with no unit, cups not counted in stock, butter
  recorded that day, half & half counted since, syrup in an unknown unit, tea
  coming to 1½ cases and a delivery fee: exactly what is listed above, with
  milk's use-by date.
- Staff see no offer and get 403; signed out gets 401; another café gets 403 or
  404; empty lists, 0, 1.5 and 10,001 units get 400.
- Asking for any product that isn't ready, a product twice, or an unknown one
  is refused, and then nothing at all is added.
- Adding milk as filled in and oat milk changed to 1 case, with beans unticked:
  exactly those amounts, dated noon UTC on the invoice's day, by the person,
  with milk's calculated use-by date; beans untouched. Audited.
- A retry, and a later different amount, add nothing.
- Two people at once: one delivery, noon in New York for a New York device.
- A count made after the list loaded: nothing added, and the list then says
  counted since.
- Today's invoice is dated now; tomorrow's offers nothing and is refused.
- A removed product isn't offered and can't be added.
- Café b's milk on an invoice for the same day is added separately; café a's
  people can't add to it, and café b can't use café a's invoice.

**Deliberate breakages, each caught, then restored:**
1. Products recorded that day not skipped.
2. Products counted since not skipped.
3. Products added from this invoice not recognised.
4. Any status accepted for adding.
5. The same product accepted twice.
6. The reference without the product.
7. Today's invoice dated noon.
8. Noon in UTC instead of the café's time zone.
9. An invoice after today offered.
10. Part packages rounded instead of left for a person.
11. No use-by date sent.
12. Other cafés' deliveries counted as recorded that day.
13. Products not counted in stock offered.
14. The checked amount ignored for the filled-in one.
15. Unconfirmed invoices allowed.
16. The detail ignoring the stock switch.
17. The route ignoring the stock switch.
18. Staff allowed to add.
19. No upper limit on units.
20. Fractions allowed.

Leaving the café out of the reference was also tried and changed nothing,
because references are already kept per café.

**Browser check.** On this computer's local preview, with the test user as
the owner and a fictional Northline Dairy invoice for yesterday (whole milk
"6 gal", oat milk 4 cartons, almond milk 2 cartons, half & half 4 qt already
recorded that day, chai "1 case" for a café that buys it by the carton, and a
delivery fee). The Playwright MCP browser couldn't start because it is set to
Google Chrome, which isn't installed. The check used `playwright-core` with its
own Chromium:
1. The box listed milk 6 gallons (use by Dec 16), oat milk 4 cartons (Dec 14)
   and almond milk 2 cartons (Dec 16), all ticked, then half & half "Already
   recorded that day" and chai "Units unclear: add it in Stock", with
   **Add 3 to stock**.
2. Desktop (1280 px) and phone (390 px) sizes: no sideways scrolling, and no
   page errors.
3. Unticking almond milk, changing oat milk to 3 and pressing the button
   saved 6 gallons of milk and 3 cartons of oat milk, dated noon in New York on
   Dec 9, with use-by Dec 16 and Dec 14, and nothing for almond milk. The box
   then showed "Added · 6 gallons" and "Added · 3 cartons", with almond milk
   still offered.
4. The preview data was then put back for the owner, who approved the screen.

## Not done here

- **Hosted:** invoices stay off on hosted sites until the owner authorizes a
  private storage area there (R4g), and exact stock is off there too.
- **"Billed more than arrived"** (R4d) is worked out when the invoice is
  confirmed, so an invoice confirmed before its delivery is recorded keeps that
  note after adding stock from it.
- **Printed use-by dates and part packages** are added from the Stock page.
