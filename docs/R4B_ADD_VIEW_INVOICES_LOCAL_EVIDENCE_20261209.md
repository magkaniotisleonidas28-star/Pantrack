# Supplier invoices R4b: add and view — local evidence

Recorded: 2026-12-09. Branch: `workstream-c/r4b-add-invoices`, based on `main`
at the merge of PR #128 (decision 0017). Step R4b of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices), following
[decision 0017](decisions/0017-supplier-invoices.md). The owner approved it on a
local preview. Migration 0066. Local evidence only: nothing was deployed and no
outside service was contacted.

## Owner choices for this step (2026-12-09)

- **Where invoices live:** an **Invoices** page in the menu (under Buying), and
  an **Invoices** tile on the Staff tablet that opens the same list with a big
  **Add invoice** button.
- **Choosing the supplier:** a names-only list (the suppliers on the café's
  products, its supplier list and earlier invoices), plus **Other supplier…**
  to type one. No prices.
- **No "Add invoice" shortcut after recording a delivery** for now.

## What changed

- **Tables** ([migration](../drizzle/0066_supplier_invoices.sql),
  [schema](../src/db/schema.ts)): `supplier_invoices` (supplier name, delivery
  day, keep-until date = delivery day + 7 years, photos or PDF, page count,
  status, who added it, at which level, from which device; who removed it and
  when) and `supplier_invoice_files` (page, SHA-256, type, size, private key).
  Triggers keep invoices as added: a new one starts unconfirmed; the only change
  allowed is removing an unconfirmed one (who and when), then recording that its
  files were deleted; no deletes; pages can't change or be added later. The
  status already allows `confirmed` for R4c, whose migration will widen the
  update trigger.
- **Private storage** ([files](../src/lib/invoice-files.ts)): pages go to an R2
  bucket bound as `INVOICE_FILES`, keyed by a hash of the café id, the invoice,
  the page and the page's SHA-256. Put-if-absent (a retry never overwrites),
  `private, no-store`, no public link, no listing; the bytes are checked
  against their SHA-256 on the way in and out.
- **Service** ([service](../src/lib/d1-supplier-invoices.ts),
  [shared rules](../src/lib/supplier-invoice-contract.ts)): files are stored
  first, then one D1 batch records the invoice and its pages, so an invoice
  never points at a missing file. The client's operation id is the invoice id: a
  repeat returns the same invoice and writes nothing; the same id with different
  pages is refused (409). Limits: up to 8 photos (JPEG, 1.5 MB each after
  preparing) or one PDF up to 10 MB, recognised by its `%PDF-` start, never by
  its name; the supplier is 1–120 characters; the delivery day is a real date,
  not in the future (one day of slack for time zones) and at most 400 days back.
- **Route** ([route](../src/app/api/invoices/route.ts),
  [permission](../src/lib/authorization.ts)): `/api/invoices`, family
  `invoices`. Listing, opening a page and **add** are `read` (every level);
  **remove** and any other action are `operate` (managers and the owner).
  Adding and removing are in the café's audit log. Off unless
  `PANTRACK_INVOICES=enabled` **and** the `INVOICE_FILES` bucket is bound;
  otherwise every call answers 404 `invoices_off` and the menu item and tile
  stay hidden.
- **Screens** ([screen](../src/components/workspace/supplier-invoices.tsx),
  [styles](../src/components/workspace/supplier-invoices.css),
  [menu](../src/components/workspace/workspace.tsx),
  [tablet](../src/components/workspace/employee-workspace.tsx),
  [address](../src/lib/workspace-address.ts) `/invoices`): invoices grouped by
  delivery day; tapping one shows page previews, and a page opens full screen
  with previous/next; a PDF opens in the browser's own viewer. **Add invoice**:
  **Take photo** (on touch screens) or **Choose file**, page previews with ×,
  the supplier list with **Other supplier…**, the delivery day (today by
  default). **Remove** asks first ("Remove this invoice? Its pages are
  deleted."). Staff see no Remove.
- **Photo preparation** ([photo prepare](../src/lib/photo-prepare.ts)):
  `preparePhoto` takes optional limits; waste photos keep exactly their old
  numbers (1568 px, 1.5 MB). Invoice photos use 2400 px (then 1800 px if
  needed) so small print stays readable.
- **Local storage only** ([local config](../wrangler.local.jsonc)): the local
  development config binds a simulated `INVOICE_FILES` bucket. The hosted
  config (`wrangler.jsonc`) is unchanged, so hosted sites keep invoices off.

## Privacy and prices

- **No money in answers.** The list and add/remove answers carry supplier
  names, dates, page counts and sizes only; prices exist only inside the page
  files. Field names avoid the Staff price test's money pattern, and the tests
  scan every invoice answer for it.
- **Hidden photo details.** Photos are re-saved on the device (canvas), which
  drops the original's location. A WebKit check on this Mac found that Safari's
  engine still writes a small Exif block (and an APP13 block) into every JPEG it
  re-saves from a canvas (blocks seen: `e0 e1:Exif ed … SOS`). A rule that
  refused Exif would have refused every iPad and Safari photo, so the server
  instead drops Exif, XMP, other application blocks and comments before storing
  and hashing (`jpegWithoutMetadata`), keeping the JFIF header, colour profile
  and the picture. Stored photos therefore never carry location, whatever the
  browser does.
- **Another café** can't list, open or remove this café's invoices: the shared
  gate refuses (403) and every query is scoped to the café (an invoice id from
  another café answers 404).

## Tests

- [`tests/supplier-invoices.mjs`](../tests/supplier-invoices.mjs) (new): the
  route for real on an in-memory database and a pretend bucket. Keep-until
  dates (including 29 February), delivery-day bounds, PDF and JPEG detection,
  hidden-detail stripping; permissions per level; signed out 401, another café
  403 (and 404 for its id under its own café); off without the switch or
  without storage; Staff add two photos, the stored row has the user, level and
  device, keys hash the café id, the add is audited; a retry returns the same
  invoice with no new file, the same id with other pages is refused; every
  level lists and opens pages byte-for-byte with `private, no-store` and
  `nosniff`; a PDF opens inline; refusals store nothing (not a PDF, not a JPEG,
  over size, PDF with photos, 9 photos, no files, blank supplier, future or
  impossible day, bad id); 8 photos allowed; a photo with Exif is stored
  without it; storage down refuses before recording and the same upload then
  succeeds; two tries landing together give one invoice; supplier names come
  from products (not removed ones), the supplier list and earlier invoices, one
  spelling each, no prices; Staff can't remove; a manager removes, it leaves the
  list, its pages stop opening, its files are deleted (on the retry when storage
  first fails), removal is recorded and repeatable; triggers refuse edits,
  deletes, late pages and a new invoice that isn't unconfirmed.
- [`tests/session-levels.mjs`](../tests/session-levels.mjs): the route is
  classified (`invoices`, actions `add` and `remove`); every level, signed out
  and another café are checked, and no answer Staff can get has a price.

## Local browser check

On a local preview (`PANTRACK_INVOICES=enabled`, the example café "Corner
Café", plus "Corner Café · tablet" where the test user is Staff; fictional
invoices from "Northline Dairy" with 2 photo pages and "Borough Roasters" as a
PDF, added through the app's own route):

- **Desktop (1280 px), owner:** the Invoices page under Buying; invoices
  grouped by day; page previews, the full-screen viewer with next page and
  Escape; **Add invoice** with a chosen JPEG, the supplier list (Borough
  Roasters, Green Valley Bakery, Northline Dairy, Service Supply, Other
  supplier…), saved ("Invoice saved · Green Valley Bakery").
- **Phone (390 px):** the same flow, the form and viewer fit the screen.
- **Tablet (1180 px), Staff:** the **Invoices** tile; the list with a
  full-width **Add invoice**; no Remove; added as Staff.
- **Remove** through the route as the owner: 200, its page then answers 404 and
  its files were deleted from the local bucket.
- **Safari's engine (WebKit) on this Mac:** the PDF answer (with the site's
  security headers) displayed inline; canvas JPEG blocks recorded above.
- The owner opened the preview in Safari and approved it.

Browser console 404s seen were older switched-off features
(`po-cart-deliveries`, `po-cart-spending-limits`, `po-draft-schedules`), not
invoices.

## Results

All run in this worktree on 2026-12-09/10 with the change staged and the
source unchanged during the run (the preview switches were on except where
noted):

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (219 test suites, including the new `supplier-invoices`) |
| `pnpm db:check` | passed (67 migrations, 0066 added) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (0066 applied earlier: its 6 triggers split as 6 statements; nothing left to apply) |
| `pnpm test:local` | passed with the main checkout's settings (its "PO drafts default off" step needs the preview switches off) |
| `pnpm products:check` | passed (see the note below) |
| `pnpm a8:check:browser` | passed |

Lint adds nothing new: the new files' only findings are the plain `<img>`
warnings the app already has elsewhere; the errors lint reports in the menu and
tablet files are on older lines (sign-out links and `any` types).

Found and fixed by the first full run: `pnpm products:check` timed out waiting
for the built site to go quiet after a reload. The screens' "are invoices on?"
check read the answer's status but never its body, so Chromium kept that
request open and the page never reached network idle (the built site answered
404 `invoices_off` in 2–3 ms; the request stayed open in three reloads out of
three). The check now reads the answer to the end and also requires
`ready: true`. `products:check` then passed alone, and the full pipeline above
was rerun on the final code.

## Hosted setup (not done; needs the owner's go-ahead)

Before invoices can be used on a hosted site (R4g), someone with the owner's
authorization must create a **private** R2 bucket, bind it as `INVOICE_FILES`
in that site's config and set `PANTRACK_INVOICES=enabled`. Until then hosted
sites are unchanged: invoices are off and the menu item and tile don't show.
Adding the binding to `wrangler.jsonc` before the bucket exists could break a
deploy, so it was not added here.

## Rollback

Revert the code: the route, page, tile and local binding go away. Migration
0066 only adds two tables and their triggers; leaving them in place is
harmless (forward repair rather than rewriting the migration). Locally stored
files sit in the simulated bucket under `.wrangler/state`.

## Handoffs and next

- **R4c** (next): lines and confirming with a fake reader. Its migration widens
  the `supplier_invoices_kept` trigger to allow `unconfirmed → confirmed`; the
  Staff price exception for lines lands there, in `tests/session-levels.mjs`.
- **R4f**: the 7-year removal job can use `keep_until`; it should also finish
  deleting files of removed invoices whose `files_removed_at` is still empty
  (a removal whose storage delete failed).
- Optional later: record a tapped staff name with each invoice (the entry-names
  table's kinds would need widening), and the "Add invoice" shortcut after a
  delivery (owner said not now).
