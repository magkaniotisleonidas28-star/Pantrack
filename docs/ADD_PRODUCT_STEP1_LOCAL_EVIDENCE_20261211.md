# Add product, step 1 — local evidence

Recorded: 2026-12-11. Branch: `workstream-c/add-product-step1`. Step 3 of the
four fixes the owner asked for after using the site (2026-12-10), after
[step 2](STAFF_PART_BOTTLES_LOCAL_EVIDENCE_20261210.md). **No migration.** The
owner approved the screen in a live local preview on 2026-12-11, including that
the supplier's code stays optional. Local evidence only: no hosted site or data
was touched, and nothing was deployed.

## What changed

The first step of Add product (and editing a product's buying details) is a
new form, [`product-form.tsx`](../src/components/workspace/product-form.tsx),
with its rules in
[`product-form-model.ts`](../src/components/workspace/product-form-model.ts):

- **No filled-in words.** A new product starts blank. The grey examples ("e.g.
  Vanilla syrup", "e.g. 750 mL") disappear when you type; before, "case" and
  "Other" were real values to delete.
- **How does it come?** The order unit is a row of taps (case, bottle, carton,
  bag, box, jar, pack, sleeve, Other). A new product's tap follows its name
  (syrup → bottle, milk → carton, beans → bag) until someone taps one. "One
  bottle holds" (the pack size) sits beneath, with an example that suits the
  unit. Step 2 already reads it ("comes in a bottle that holds 750 mL").
- **Category** is picked from a list: the café's own categories plus common
  ones, "Other" last, and "A new category…". None chosen saves "Other".
- **Only the name, supplier and how it comes are required.** A blank price is
  saved as not known (not $0). The supplier's product code and the product link
  wait under "More details (optional)". A missing answer is named in one short
  line, which clears when you change something.
- **The server accepts a product without a supplier code** (the owner's
  choice). Such a product can be counted and used in recipes, but the Order
  page leaves it out and preparing an order with it is refused with "Add a
  supplier, SKU and price…", as before for a missing price. The product panel
  shows "Not set" for a missing code. Name, supplier, pack and unit stay
  required on the server.

Also changed: `workspace.tsx` (uses the form; a new product starts blank),
`product-panel.tsx` ("Not set") and `product-panel.css` (labels and the unit
taps use the existing filter-chip look, wrapping on phones). The repeatable
browser script `tests/browser/stock-entry-app.mjs` fills in the new form.

**Compatibility and rollback.** Saved products have the same shape. Rolling
back restores the old form; products saved without a code would then need one
before their next edit.

## Verification

| Check | Result |
| --- | --- |
| `node tests/product-form.mjs` (new) | Passed |
| `node tests/product-removal.mjs` (saving without a code, refused order, required answers added) | Passed |
| Deliberate breakages | 10 of 11 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (227 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

**Deliberate breakages, each then restored.** Caught: the name, how it comes
or what one holds not required; a blank price saved as a known $0; no "Other"
fallback; a price above the server's limit allowed; no link check; "Other" not
last in the list; the server still requiring a code; the server accepting a
blank pack. Missed: a guessed unit outside the taps, which can't happen today
(every container the name guess gives is one of the taps).

**Browser check.** On this computer's local preview, as the owner of the
fictional preview café. The Playwright MCP browser can't start here (it is set
to Google Chrome, which isn't installed), so the check used `playwright-core`
with its own Chromium at laptop (1280 px) and phone (390 px) sizes:
- The form opened blank with no unit or category chosen. Typing "Hazelnut
  syrup" chose bottle and showed "One bottle holds (e.g. 750 mL)".
- Saving with only a name asked "Choose a supplier."; then "Enter what one
  bottle holds."
- Tapping case stopped the name guessing.
- Saving sent the product with unit bottle, pack 750 mL, category
  "Syrups & sauces", no code and price not known, and step 2 opened with
  "bottle that holds 750 mL" filled in.
- Editing it showed the same answers, and renaming kept its unit.
- No sideways scrolling and no page errors. The preview data was then put back
  for the owner, who approved the screen.
