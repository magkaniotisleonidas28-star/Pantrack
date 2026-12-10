# Supplier invoices R4d: compare and update costs — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/r4d-invoice-costs`, based on `main`
at the merge of PR #132 (R4c). Step R4d of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices), following
[decision 0017](decisions/0017-supplier-invoices.md). The owner approved it on a
local preview. Migration 0068. Local evidence only: nothing was deployed, no
outside service was contacted, and no paid reader exists yet.

## Owner choices for this step (2026-12-10)

- **Billed more than arrived:** confirming asks **"Billed more than arrived.
  Confirm anyway?"**, as for "Doesn't add up" (someone may have forgotten to
  record the delivery). Confirming anyway is recorded.
- **Products not counted in stock:** their deliveries can't be recorded in
  Pantrack, so they skip the delivery check; the line says **Not counted in
  stock**. Their price is still compared.
- From decision 0017 (6): the confirm step lists every price that differs (up
  or down, or a product with no price yet), all ticked; only ticked prices
  change.

## What changed

- **Comparing (managers and the owner, before confirming).** Each product on
  the saved lines is compared with:
  - **the café's price**, per the product's buying unit. **Price went up** is a
    flag; a lower price and a first price show as quiet notes;
  - **the deliveries recorded that day** (stock arrivals typed on the Stock
    page or received from an order), in the café's time zone (the device's,
    sent with the request). **Billed more than arrived** when the invoice
    charges for more than arrived by over a thousandth, or when nothing was
    recorded that day ("None recorded that day"). Several deliveries in a day
    are added; several lines for one product are added.
- **Units.** A line in the product's buying unit (or with no unit) compares
  directly; short forms and plurals count ("CS", "Cases." for case; "ea" for
  each). A line in a measure ("gal", "lb", "fl oz", "each") is turned into
  buying units through what one holds: the stock set-up's amount, else the
  pack as costs (C1) reads it ("4 × 1 gallon"). Any other unit, a product whose
  lines disagree on the price, or half an item of a counted product isn't
  compared ("Price not checked · unit differs"): Pantrack never guesses. Free
  lines say nothing about the price.
- **Confirming.** The confirm step lists the price changes, all ticked
  ("Half & half $3.95 → $4.10 per quart"); the person can untick any. The
  server works the comparison out again and refuses a ticked price that is no
  longer offered, or whose starting price changed since it was shown
  (`prices_changed`: "Prices changed since you checked. Check again."). The
  confirmation, each ticked price change and each product's new price are
  saved in one batch; the product keeps everything else (name, pack, supplier)
  and is marked as having a known price. Removed products can't be changed.
  The confirmation records how many products were billed for more than arrived.
- **Retries.** A repeated confirm with the same id returns the earlier result
  and changes no price a second time; the same id with other prices, or a
  second confirm, is refused.
- **After confirming.** The invoice shows **Prices updated** with each change,
  and "· billed more than arrived" when confirmed anyway. The Products list in
  the open page reloads, so an older copy of a product can't put the old price
  back when it is next edited.
- **Staff** see the lines and totals as before, never the comparison or the
  price changes (they hold the café's prices).

## Database (migration 0068)

- `supplier_invoice_price_changes`: one row per product a confirmed invoice
  changed (price before, or none; price after; who, at which level, when; the
  confirm's operation id). Checks: the new price between 1¢ and the product
  save's limit, different from the old one; only managers and the owner.
- `supplier_invoice_confirmations.billed_more`: products billed for more than
  arrived when confirmed; empty for R4c confirmations. A trigger makes every
  new confirmation record it.
- Triggers: a price change is written only inside its confirm (a confirmation
  with the same operation id, on an invoice still unconfirmed in that batch)
  and only while the product still has the price shown and isn't removed;
  it is written before the product's update, so the update never overwrites a
  newer price. Price changes are never updated or deleted.
- Drizzle wrote the new column as a plain `ALTER TABLE … ADD` (no table
  rebuild), so R4c's confirmation triggers stay as they are. Wrangler applied
  0068 locally as 8 commands; its 4 triggers are present.

## Tests

- New `tests/supplier-invoice-costs.mjs`, with the comparison on its own and
  then on the real route, every migration and the real stock service:
  - units: buying unit, blank, plurals and short forms, the stock set-up's
    buying label, measures, and words left alone ("bottle", "ct");
  - prices: up, down, same, new; gallons into cases through the pack, pounds
    into bags; the stock set-up's case ahead of the pack; a case and gallons
    agreeing; two prices; free lines; unknown units; too high;
  - deliveries: not counted; none recorded; short; complete; more arrived than
    billed (not flagged); cases plus single items; gallons recorded against
    cases billed; a conversion off by a hair (not flagged); unknown units; half
    an item; a set-up without a case size;
  - days in a time zone (New York and Sydney); unknown zones fall back to UTC;
  - with the database: milk recorded the evening before, that afternoon and
    that evening (New York) is 3 of 4 cases in UTC and 4 of 4 in New York; oat
    milk recorded as single cartons against cases; cups not counted;
  - Staff get no comparison and no price changes; another café's owner gets
    "not found"; another café's product of the same id is untouched;
  - confirming: Staff refused; billed more needs "anyway"; a wrong new price,
    a product not offered, another café's product and a stale starting price
    are refused; a product ticked twice is refused; a price edited before
    confirming, and one edited in the moment between the check and the save
    (the database refuses the batch: nothing confirmed, the newer price kept);
    an unknown price offered as new; only the ticked price changes, with its
    history row; the rest of the product unchanged; a retry changes nothing
    twice; the same id with other prices and a second confirm are refused;
  - the database refuses editing or deleting price changes, writing one after
    confirming, and a confirmation without its delivery check.
- Each of four deliberate breakages was caught by this test: no "anyway" for
  billed more, the database not checking the price shown, saving every offered
  price instead of the ticked ones, and ignoring the time zone.
- `tests/supplier-invoice-lines.mjs` (R4c) now expects the confirmation's
  delivery check and its (empty) price changes.

## Local browser check

On the local preview (fictional café, prices and deliveries set on this
computer only; the device in New York time). The Northline Dairy example's
lines match its picture; the café's Almond milk price was set to $3.75 and Half
& half to $3.95, and this morning's deliveries recorded (6 almond, 4 half &
half, 1 of the 2 oat milk):

- **Desktop, owner:** Almond milk "Price down · $3.75 → $3.60 per carton";
  Half & half **Price went up** "$3.95 → $4.10 per quart"; Oat milk **Billed
  more than arrived** "1 of 2 arrived". **Confirm invoice** listed both prices,
  ticked, and asked "Billed more than arrived. Confirm anyway?". With Almond
  milk unticked, confirming updated only Half & half ($4.10; Almond milk stayed
  $3.75), showed **Prices updated** and "Confirmed by Owner · Dec 10 · billed
  more than arrived", and the page reloaded its product list once. No page
  errors. The example was then put back unconfirmed for the owner.
- **Phone:** the notes and the price list fit the screen (no sideways
  scrolling); each price falls under its product name.

## Results

All run in this worktree on 2026-12-10 with the change staged and the source
unchanged during the run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (221 test suites, including the new `supplier-invoice-costs`) |
| `pnpm db:check` | passed (69 migrations, 0068 added) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (0068 applied earlier as 8 commands; nothing left to apply) |
| `pnpm test:local` | passed with the main checkout's settings |
| `pnpm products:check` | passed (the built site's fresh database had all 69 migrations) |
| `pnpm a8:check:browser` | passed |

Lint adds nothing new: the new and changed invoice files have no findings; the
menu file has the same 7 older errors and 2 warnings as `main`, and the invoices
screen the same three older plain `<img>` warnings (R4b).

## Rollback

Revert the code: invoices are compared and confirmed as in R4c, and no prices
change. Migration 0068 adds a table, a column and triggers; leaving it is
harmless (forward repair, never rewriting the migration). The confirmation
trigger then needs every new confirmation to record its delivery check, so a
rollback that keeps 0068 must drop `supplier_invoice_confirmations_billed_more`
in a new migration. Prices already changed stay, each with its history row.

## Handoffs and next

- **Recording deliveries.** Confirming an invoice doesn't change stock:
  deliveries are still recorded separately (decision 0017, "How it works" 1),
  and that record is what the invoice is checked against. Recording a delivery
  from a confirmed invoice is listed under "Later" in decision 0017; the owner
  asked about it on 2026-12-10.
- **R4e:** the real reader behind the owner's switch and the $10 cap.
- **R4f:** the 7-year removal must also handle `supplier_invoice_price_changes`
  (it refers to the confirmation; "cost changes already made stay") in its own
  migration.
- Costs (C1–C3) read the product's price, so stock value, waste cost and item
  cost follow a confirmed price change with no change of their own.
