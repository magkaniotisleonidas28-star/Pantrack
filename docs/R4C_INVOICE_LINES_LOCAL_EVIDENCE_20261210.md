# Supplier invoices R4c: lines and confirming — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/r4c-invoice-lines`, based on `main`
at the merge of PR #131 (R4b). Step R4c of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices), following
[decision 0017](decisions/0017-supplier-invoices.md). The owner approved it on a
local preview. Migration 0067. Local evidence only: nothing was deployed, no
outside service was contacted, and no paid reader exists yet.

## Owner choices for this step (2026-12-10)

- **Who fills in lines:** managers and the owner type, fix and confirm them.
  Staff add the pages and see the lines, prices included, but can't change
  them.
- **Where waiting invoices show:** a **Check 2 invoices** task in Home's To do
  and a count next to **Invoices** in the menu, for managers and the owner.
- **When it doesn't add up:** it can still be confirmed, after **"Doesn't add
  up. Confirm anyway?"** (suppliers round in their own ways). Different items
  must be matched or marked Not stock first (decision 0017: never guess).

## What changed

- **Lines.** Each line has an item, quantity, unit, unit price and line total
  (money in whole cents), plus the invoice total. A line is matched to one of
  the café's own products, marked **Not stock** (a fee, tax, deposit or
  credit), or neither yet (**Different item**). A product line needs a
  quantity and can't be below zero. Up to 60 lines.
- **Saving.** Each save is a new version; all versions are kept. A save names
  the version it started from, so two people can't overwrite each other ("Someone
  else changed these lines. Reload them."). A retried save (same operation id)
  returns the earlier save, even after the catalog changed.
- **Reading.** **Read lines** asks a reader to propose lines. Only the offline
  test reader exists (`PANTRACK_INVOICE_READER=fake`, set only in local
  settings). It never looks at the pages: it writes lines for up to three of the
  invoice supplier's products at their catalog price, plus a delivery fee it
  can't match. Every reading is recorded (and a failed one too), but a reading
  is **never** saved as the lines: it only fills the form, and a person saves.
  Whatever a reader returns is checked like untrusted text: only the café's own
  products (never removed ones or another café's), sensible numbers, no "not
  stock" from a reader.
- **Flags.** **Different item** (unmatched, or its product was removed since)
  and **Doesn't add up** (quantity × price more than a cent from the line
  total, or the lines not equal to the invoice total to the cent). Worked out
  by one shared function on the screen and the server.
- **Confirming.** Managers and the owner confirm the latest version. Refused
  while there are different items; refused with `doesnt_add_up` unless the
  person confirms anyway, which is recorded. A repeated confirm (same id)
  changes nothing; another confirm of a confirmed invoice is refused. A
  confirmed invoice can't get new lines, readings or be removed.
- **Screens.** Inside an opened invoice: the lines (item, quantity × price,
  product or Not stock, total), the lines' sum and the invoice total, and the
  flags. Managers and the owner get **Read lines** / **Type lines**, **Edit
  lines** and **Confirm invoice**. The list shows each invoice's total and
  **Confirmed** or (for managers and the owner) **To check**. A blank line total
  is worked out from quantity × price.
- **Fixed from R4b:** the Invoices page shared its React key with the
  always-loaded order drafts, which made the browser warn about duplicate
  keys; it now has its own key. (Stock summary has the same older warning; not
  changed here.)

## Database (migration 0067)

- `supplier_invoice_line_versions` (version, operation id, the lines as JSON,
  typed or from a reading, who saved and at which level),
  `supplier_invoice_readings` (reader, outcome, the checked proposal) and
  `supplier_invoice_confirmations` (the version confirmed, whether it added
  up, who and when).
- Triggers keep them as written: versions follow one another, only on an
  unconfirmed invoice; a save from a reading names a successful reading of the
  same invoice; readings only of unconfirmed invoices; a confirmation only of
  the latest version; nothing is updated or deleted. Only managers and the
  owner appear as savers and confirmers (checks).
- `supplier_invoices_kept` is replaced to also allow `unconfirmed → confirmed`,
  only when a confirmation exists. Wrangler applied 0067 locally as 17
  commands (3 tables, 2 indexes, the drop and 10 triggers, plus its own
  record); all 15 invoice triggers are present.

## Levels and prices

- `invoices` family: list, open, details and add stay `read` (every level);
  `lines`, `read`, `confirm` and `remove` are `operate` (managers and the
  owner). Staff are refused with 403; signed out 401; another café 403, and an
  invoice of café A asked for under café B is "not found".
- Invoices are the one place Staff see prices (decision 0017, 3): the lines and
  invoice totals. Staff get no product list (managers and the owner get names
  only, never catalog prices). `tests/session-levels.mjs` runs with invoices
  off, so its Staff price scan stays strict for everything else.

## Tests

- New `tests/supplier-invoice-lines.mjs` (with a shared
  `tests/helpers/invoice-harness.mjs`), on the real route and every migration:
  - arithmetic: 2.5 × $3.99 rounds to $9.98; a supplier's cent of rounding
    still adds up, three cents don't; fees and tax as Not stock (tax with only a
    total); discounts below zero; the total to the cent; typed amounts and
    quantities;
  - readings: only the café's own, active products; a product line without a
    quantity left for a person; a reader's "not stock" ignored; at most 60
    lines; a failing reader recorded and nothing saved; a retried reading is the
    same reading; one reading id per invoice; a reading never saves lines;
  - saving: another café's product, a removed product, product + not stock, no
    quantity, below zero, four decimals, another invoice's reading and a stale
    version are refused; a retried save is the same save (also after a product
    is removed); one save id for one set of lines;
  - confirming: different items first; doesn't add up only with "anyway",
    recorded as not adding up; stale versions refused; a repeated confirm
    changes nothing; audited; nothing changes after; the waiting count;
  - the database refuses edits, deletes, skipped versions, mismatched readings,
    confirming an older version and Staff as saver, even past the route.
- `tests/supplier-invoices.mjs` (R4b) now expects `toCheck` in the status
  answer and an empty invoice total before lines.
- `tests/session-levels.mjs`: the new actions are classified (372 route calls).

## Local browser check

On a local preview (`PANTRACK_INVOICES=enabled`,
`PANTRACK_INVOICE_READER=fake`), with fictional example invoices whose pages
show exactly the lines the test reader proposes:

- **Desktop, owner:** the menu read "Invoices, 3 to check". **Read lines**
  filled in the lines with the delivery fee as **Different item**; a misread
  price showed **Doesn't add up** with "6 × $1.00 = $6.00" at once; marking the
  fee **Not stock** cleared the flag; **Save lines**, then **Confirm invoice** →
  "Confirm this invoice? Lines can't be changed after." → **Confirmed by
  Owner**. The row showed the total and **Confirmed**; the menu count dropped
  to 2; Home showed **Check 2 invoices**, which opens Invoices.
- **Phone:** typing two lines (a product, and tax as Not stock with only a
  total): the blank total came from quantity × price; the line fitted the
  screen (no sideways scrolling); saved.
- **Tablet, Staff:** the saved lines and prices, read-only: no buttons and no
  "To check".
- The owner noticed the first example invoices' pictures didn't match their
  lines. The examples were redrawn from the test reader's own lines (and the
  example products given realistic prices, locally), and each reading was
  checked against its pages: Northline Dairy $50.70, Green Valley Bakery
  $11.60, Borough Roasters $661.00.

## Results

All run in this worktree on 2026-12-10 with the change staged and the source
unchanged during the run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (220 test suites, including the new `supplier-invoice-lines`) |
| `pnpm db:check` | passed (68 migrations, 0067 added) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (0067 applied earlier as 17 commands; nothing left to apply) |
| `pnpm test:local` | passed with the main checkout's settings |
| `pnpm products:check` | passed (see the note below) |
| `pnpm a8:check:browser` | passed |

Lint adds nothing new: the new files have no findings; the menu file has the
same 7 older errors and 2 warnings as `main`; Home's one warning
(`companyName` unused) and the invoices screen's three plain `<img>` warnings
(R4b) are older too.

Found and fixed by the first full run: `pnpm products:check` timed out waiting
for the built site to go quiet after a reload. The stock alerts answer was a
503 ("no such table: inventory_delivery_clearances"): the built-site
simulator's fresh database had only migrations 0000–0063. The simulator runs
`wrangler d1 migrations apply` through `spawnSync`, and Wrangler reprints the
whole migration list after each batch; with 0067 its output passed Node's
default 1 MB buffer (1,125,615 bytes), so Node stopped reading, the later
migrations were skipped, and the run still exited 0 (`error: ENOBUFS` was not
checked). `scripts/built-site-simulator.mjs` now allows 256 MB and refuses a
run with an error; its database then had all 68 migrations, `products:check`
passed alone, and the full pipeline above was rerun on the final code. The
alerts screen also reads an answer's body only when it succeeds, which is why
the failed request stayed open (left as it is; see Handoffs).

## Rollback

Revert the code: the lines, reading and confirming go away and invoices behave
as in R4b. Migration 0067 adds three tables and triggers and replaces one
trigger with a wider one; leaving it in place is harmless (forward repair,
never rewriting the migration). A rollback that must forbid confirming again
would restore R4b's `supplier_invoices_kept` in a new migration.

## Handoffs and next

- **R4d** (next): compare with that day's deliveries (**Price went up**,
  **Billed more than arrived**) and list the price changes, all ticked, on the
  confirm step; ticked ones saved through the normal product save. The confirm
  action and its "Confirm this invoice?" step are where that list goes.
- **R4e:** the real reader behind the owner's switch and the $10 cap, checked
  before each reading; `PANTRACK_INVOICE_READER` and the readings table are
  ready for it. Reading automatically after an invoice is added fits there.
- **R4f:** the 7-year removal must replace the "kept as written" triggers on
  lines, readings and confirmations (and allow confirmed invoices to be
  removed), in its own migration.
- Hosted use still needs the owner's go-ahead for private storage (R4g).
- Shared test tooling: `scripts/built-site-simulator.mjs` (used by the built-site
  browser checks) changed only in how it runs migrations (bigger output buffer,
  fails on a cut-off run). The stock alerts loader (`useStockAlerts`, R2b)
  leaves a failed answer's body unread, which keeps the request open in
  Chromium; reading it always would make built-site checks fail clearly
  instead of timing out.
