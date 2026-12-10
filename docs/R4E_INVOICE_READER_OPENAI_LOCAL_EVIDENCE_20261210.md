# Supplier invoices R4e part 2: the OpenAI reader — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/r4e-openai-reader`, built on R4e
part 1 (PR #134). Step R4e (part 2) of the
[roadmap](STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices), following
[decision 0017](decisions/0017-supplier-invoices.md). No migration. The checks
below use a pretend connection. After them, the owner authorized one **paid
test on this computer** (4 made-up invoices with their key; see
[Paid test](#paid-test-local-server-real-openai)). Nothing was deployed, and no
hosted site was used ([setup](INVOICE_READING_OPENAI_SETUP.md)).

## What changed

- **The reader** ([`openai-invoice-reader.ts`](../src/lib/openai-invoice-reader.ts)):
  the owner's OpenAI account, the model already reviewed for photo waste and
  cart preparation (`gpt-5.4-mini-2026-03-17`, $0.75 / $4.50 per million input
  / output tokens), one request per reading, no retries, `store: false`, a
  strict JSON form, `redirect: 'manual'`, a 90-second limit, at most 256 KB
  back. Every failure is one generic error, with nothing from OpenAI, the
  address or the key.
- **What is sent:** the invoice's pages (each photo as a picture at "high"
  detail, or the PDF as a file) and the café's products as `p1`, `p2`… with
  name and unit only: never internal IDs, prices or anything else. The invoice
  supplier's products come first, up to 200. Text on the invoice is content,
  never instructions; the model copies numbers as printed, never works them
  out, and names a product only when the line clearly is that product.
- **What comes back** is turned into the R4c reading: dollars into cents, each
  `p` ref back into the café's own product, anything else unmatched. The usual
  checks then apply (R4c): only the café's products, a line with no total left
  out, nothing marked "not stock", and a person checks and saves.
- **The cost bound, before sending.** The most a reading can cost is worked
  out first: every byte of text counted as a token, up to 3,000 tokens per
  photo, up to 6,000 per PDF page, and the full 4,000-token output allowance.
  With a full catalog this is at most **$0.059 for 8 photos** and **$0.077
  for an 8-page PDF**, under the **$0.10** reserve each reading holds (part 1).
  A reading that could cost more is never sent.
- **PDF pages are counted before sending**
  ([`pdfPageCount`](../src/lib/openai-invoice-reader.ts)): every page object
  and the largest page-tree count, including inside compressed object streams,
  so the count can only be high. An encrypted PDF, an object stream it can't
  open, or no pages found means "unknown", and the PDF isn't read.
- **Refused before sending costs nothing**
  ([`invoice-reader.ts`](../src/lib/invoice-reader.ts),
  [`d1-invoice-reading.ts`](../src/lib/d1-invoice-reading.ts)): a reader that
  refuses before sending (`ReaderNotSent`: a file it can't read, or over the
  bound) settles the claim at $0, and the invoice says "This invoice can't be
  read automatically. Type the lines in." Any other failure keeps the $0.10
  reserve, since it may have been billed.
- **What OpenAI reports is recorded.** The reading's cost is worked out from
  the tokens OpenAI reports, so the month's total stays true. A reading over
  its estimate (not expected) is still recorded as reported, and logged
  without content.
- **Which reader** ([`invoice-reader-setup.ts`](../src/lib/invoice-reader-setup.ts)):
  `PANTRACK_INVOICE_READER=fake` is the pretend reader; `openai` uses the key
  in the `OPENAI_INVOICE_API_KEY` secret, never in the code or Git; anything
  else means no reader.
- **On screen:** a reading by OpenAI says "Filled in by AI. Check each line
  against the pages."
- **No spending on screen (the owner, 2026-12-10):** "hide the mention of API
  usage from the UI because users would not be able to do anything with that
  information. Usage will be tracked through Pantrack's developers." Part 1's
  owner-only line ("Reading: $0.00 of $10.00 used this month."), its address
  (`GET /api/invoices/reading`) and its `invoice-reading` permission family are
  removed. At the cap, an invoice says "Reading is paused until next month.
  Type the lines in.", with no money. The cap itself is unchanged. Developers
  see each reading's provider, model, tokens and cost in
  `supplier_invoice_reading_claims`, and the OpenAI project's usage page.

## Verification

| Check | Result |
| --- | --- |
| `node tests/openai-invoice-reader.mjs` | Passed |
| `node tests/supplier-invoice-reading.mjs` and the other invoice tests | Passed |
| Deliberate breakages | 7 of 7 caught (see below) |
| PDF page counts on browser-made PDFs (1, 3 and 6 pages) | Matched the Mac's PDFKit |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (223 suites) |
| `pnpm db:check` | passed (70 ordered migrations; none added here) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed in a temporary copy at the same commit with the main checkout's settings (the preview's settings turn on previews this check expects off, and its file is never swapped once it holds the owner's key) |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

[`tests/openai-invoice-reader.mjs`](../tests/openai-invoice-reader.mjs), with a
pretend connection, covers: which reader the settings choose (none without a
key or without `openai`); the request (address, method, `redirect: 'manual'`,
key header, time limit, pinned model, `store: false`, no reasoning, output
limit, strict form with at most 60 lines, the instructions); the product list
(the supplier's first in any case or spacing, refs only, no IDs or prices);
photos as pictures and a PDF as a file; dollars to cents and refs to products,
with unknown refs unmatched; the R4c checks afterwards; page counting (plain,
inside a compressed object stream, unknown filters, broken data, predictors, no
pages, encrypted, old copies counting high); the worst case under the reserve
with 500 products of long names; six refusals before sending, with nothing sent
(a 40-page PDF, uncountable pages, no file, an unknown picture type, no photos,
9 photos); eleven failures after sending, each tried once and generic (redirect,
HTTP error, incomplete, refusal, two answers, not JSON twice, usage missing,
negative or fractional, too large), plus a network error and a time-out; and a
reading over its estimate recorded as reported and logged.
[`tests/supplier-invoice-reading.mjs`](../tests/supplier-invoice-reading.mjs)
adds: a reader refusing before sending settles the claim at $0 and records a
failed reading; at the cap the refusal and the owner's and managers' answers
carry no money or spending fields (a deliberate leak of spending into the
invoice answer was caught). `tests/session-levels.mjs` no longer lists the
removed address.

Deliberate breakages, each caught and then restored (checked with `cmp`): no
cost bound; `store: true`; following redirects; ignoring object streams when
counting PDF pages; sending the `p` refs as product IDs; a refused reading
keeping its reserve; spending added to the invoice answer.

## Paid test (local server, real OpenAI)

On 2026-12-10 the owner saved their own key ("Pantrack invoices") in the
preview's local settings file and wrote: "the key is saved, i authorize a paid
test". That was for the 4 made-up invoices proposed beforehand, at most $0.40
in all. The key was never shown, printed or copied. The preview's reader was
set to `openai` only for the run and set back to `fake` straight after. The
server was stopped first, so opening an invoice in the preview can't start a
paid reading.

**How it ran.** A script drew 4 fictional invoices for the fictional preview
café and added them through the app's own API as the local test user. It then
asked for one reading of each, stopping at the first failure; none failed. It
sent exactly **4 requests**. No retries, and no browser opened an invoice. The
photos were tilted pages on a dark background, saved as JPEG. The PDFs were
browser-made letter pages.

| Invoice | Lines read | Printed lines matched | Total | Products matched | Time | Tokens in / out | Recorded cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A. One-page photo, dairy, 4 products + surcharge | 5 | 5 of 5 | $134.70 ✓ | 4 of 4, surcharge none | 3.2 s | 3,521 / 206 | $0.0036 |
| B. Two-page photo, supplies, credit, fee, tax | 9 | 9 of 9 | $232.14 ✓ | 6 of 6, credit to lids, fee and tax none | 2.9 s | 6,462 / 342 | $0.0064 |
| C. One-page PDF, coffee, shipping | 3 | 3 of 3 | $328.00 ✓ | 2 of 2, shipping none | 2.1 s | 742 / 121 | $0.0011 |
| D. Three-page PDF, bakery week, 13 lines | 13 | 13 of 13 | $263.10 ✓ | croissants 6 of 6; muffins and almond croissants none | 3.4 s | 1,155 / 523 | $0.0032 |

**Total recorded: $0.0143** (14,275 µ$) for 4 readings. Of the authorized $0.40,
about 1.4 cents was used; OpenAI's usage page is the bill.

- Every quantity, unit, unit price, line total and invoice total matched the
  printed invoice, including the credits (−$10.00, −$6.60). The tax line had
  no quantity or unit price, as printed.
- Products: products only on the invoice were left unmatched (muffins, almond
  croissants; "Almond croissants" did not match "Croissants"). Fees, shipping
  and tax got no product. Both credit lines were matched to the product they
  credit (lids, croissants); a person checks that before saving.
- No reading went over its pre-send maximum: no `invoice_reader.over_estimate`
  line in the server log, and no errors. PDFs used far fewer tokens than the
  6,000-a-page allowance (742 for one page, 1,155 for three). The allowance
  stays as it is: scanned PDFs, sent as page pictures, cost more.
- The cap records show 4 `read` claims settled at their actual cost, under the
  model `gpt-5.4-mini-2026-03-17`.

The made-up files, the script and its results are kept outside the repository
on this computer only. They contain no key and no real data.

## Not done here

- **Real supplier invoices.** The paid test used clean made-up invoices.
  Handwriting, blurry or dark photos, scanned PDFs and PDFs from accounting
  programs are untested with the real reader. Browser-made PDFs were counted
  correctly, and the counter opens compressed object streams (tested with
  made-up files). The owner trial (R4g) should include a few real invoices.
- **Hosted:** invoices stay off on hosted sites until the owner authorizes a
  private storage area and the key there (R4g).
