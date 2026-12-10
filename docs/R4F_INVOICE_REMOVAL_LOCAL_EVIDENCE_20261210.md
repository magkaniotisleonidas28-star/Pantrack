# Supplier invoices R4f: removal after seven years — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/r4f-invoice-removal`. Step R4f of
the [roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices),
following [decision 0017](decisions/0017-supplier-invoices.md) point 4: "Kept
for 7 years, counted from the invoice date, then removed automatically."
**Migration 0070.** Local evidence only: no hosted site, storage area or data
was touched, and nothing was deployed.

## What changed

- **When.** Each invoice has had a kept-until day since R4b: its delivery day
  seven years on (29 February becomes 28 February), shown as "kept until
  2033". It is removed once that day is over everywhere: from the second UTC
  day after it. So an invoice delivered on 10 December 2026 is kept until 10
  December 2033 and removed on 12 December 2033 (UTC). The database's own clock
  decides, the same one its rules use.
- **What.** The invoice whole: its pages in private storage, its lines (every
  saved version), readings, reading costs, confirmation and the price changes
  it recorded. **Product costs it changed stay** with the products.
- **The record.** Each removal adds a row to `supplier_invoice_removals` with
  only the café, invoice id, delivery day, kept-until day and removal time. No
  supplier name, amounts or people. It isn't shown on any screen.
- **The job** ([`invoice-removal.ts`](../src/lib/invoice-removal.ts)) runs on the
  existing 15-minute trigger beside stock summaries, so no new trigger is
  added. Each run takes at most 20 invoices, oldest first. For each, it first
  deletes the pages from storage, then in one database batch it writes the
  record and deletes every row. If storage or the database fails, the invoice
  stays whole or keeps its rows, and the next run tries again. A run logs
  `invoice_removal.run` only when it removed, cleared or failed something.
- **Files left behind.** The job also finishes deleting the pages of an invoice
  removed by mistake when the person's own try couldn't (R4b's "removing again
  finishes" now happens on its own).
- **Without private storage** (hosted sites today) the job does nothing at all,
  not even a query.

## Database rules (migration 0070)

- `supplier_invoice_removals`: a removal can be recorded only for an invoice that
  exists, with the same delivery and kept-until days, and whose kept-until day
  is over (`keep_until < date('now','-1 day')`). Records are never changed or
  deleted.
- The seven "kept" rules that refused every deletion now allow one only for an
  invoice with a removal record: price changes, confirmations, line versions,
  readings, reading costs and pages. The invoice itself can be deleted only when
  its kept-until day is over, it has a record, and nothing of it is left in
  any of those six tables. The table links (foreign keys) also hold.
- Two indexes: one by kept-until day, so the job's search reads nothing when
  nothing is due, and one by status and files-removed time for files left
  behind.
- Every rule was applied by Wrangler as one statement (checked in the local
  database's `sqlite_master`). There is no `CASE`.

**Compatibility.** Nothing else changes for any screen or route. Every
deletion the app could not make before is still refused for any invoice not
past its date. Older code never deletes, so rolling the code back is safe with
0070 in place. **Forward repair:** a new migration can put back the
unconditional rules. Removed invoices can't be brought back; that is the point
of the removal. Invoices can be added up to 400 days after delivery, so no
real invoice can be removed before late 2032.

The roadmap had "Likely no" for schema. A migration was needed because the
existing rules refuse any deletion.

## Verification

| Check | Result |
| --- | --- |
| `node tests/supplier-invoice-removal.mjs` (new) | Passed |
| Other invoice tests, `stock-summary`, `clover-scheduled-sync`, `session-levels` | Passed |
| Deliberate breakages | 15 of 15 caught (see below) |
| Local server check | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (224 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (0070 applied earlier in this copy; nothing left to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

The test ([`tests/supplier-invoice-removal.mjs`](../tests/supplier-invoice-removal.mjs))
counts dates from the real today, because the rules use the database's clock.
It covers:

- An invoice past its date that has something in every table (2 pages, a
  reading and its cost, lines, a confirmation and a price change), plus an
  older plain one. Both are removed whole, their pages deleted, each recorded
  with only its ids and dates.
- The milk price the confirmation changed stays.
- Invoices whose kept-until day was yesterday or is today are kept with their
  pages, as is a new one.
- Another café's invoice with the very same id is untouched throughout.
- Running again does nothing. With storage down, the invoice stays and the next
  run removes it. A batch of one takes the oldest first.
- Pages left behind by a failed "remove" are cleared, and that invoice's record
  stays until its own seven years.
- The database refuses each of these, even when the code doesn't stop them:
  - deleting a new invoice, its pages, readings or reading costs;
  - a record for an invoice not yet past its date, or for no invoice;
  - changing or deleting a record;
  - deleting rows of an unrecorded invoice past its date;
  - deleting an invoice while any one kind of row is left (each of the six
    tested alone, with table links off, so the rule itself is what refuses);
  - deleting an invoice not yet past its date, even with a record made by going
    around the record rule.
- A record left by an earlier try doesn't stop the job, and the first record
  stays.
- No storage: nothing is removed.
- The Worker runs the job on the 15-minute trigger beside stock summaries, and
  not on Clover's 10-minute one.

**Deliberate breakages, each caught, then restored and compared:**
1. The job's date one day later.
2. Pages looked up without the café.
3. Price changes left out of the batch.
4. No record written.
5. Files left behind not cleared.
6. The record rule without its date.
7. Pages deletable without a record.
8. The invoice rule without one of its six "nothing left" checks, once for each
   kind of row (six breakages).
9. The invoice rule without its own date check.
10. The job left off the trigger.

**Local server check (Wrangler's local runtime, real local D1 and R2).** This
copy's local database and storage held a fictional café with three fictional
invoices, one page each:
- kept until 2026-12-08 (past);
- kept until 2026-12-09 (the edge);
- kept until 2033-12-10 (new).

On 2026-12-10 (UTC):
1. Firing the 10-minute trigger removed nothing.
2. Firing the 15-minute trigger removed only the past invoice. It logged
   `{"event":"invoice_removal.run","removed":1,"filesCleared":0,"failed":0}`
   and wrote its record (delivery day 2019-12-08, kept until 2026-12-08).
3. Its page was gone from local storage ("The specified key does not exist").
4. The edge invoice's page downloaded byte for byte.
5. A second firing changed nothing, and no errors were logged.

## Not done here

- **Hosted:** invoices stay off on hosted sites until the owner authorizes a
  private storage area there (R4g). Without it the job does nothing.
- **A stuck invoice.** One that keeps failing (not a storage outage) is logged
  as `invoice_removal.error` on each run. If 20 ever did, newer ones would wait
  behind them until a developer fixed the cause.
- **The accountant's check** of seven years (decision 0017) is still the
  café's to make. Changing the period later only changes new kept-until days.
