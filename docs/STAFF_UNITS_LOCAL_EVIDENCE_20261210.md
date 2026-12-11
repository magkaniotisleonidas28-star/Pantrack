# Staff screens: unit names, pumps first and containers — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/staff-units`. Step 1 of the four
fixes the owner asked for after using the site (2026-12-10); the plan was agreed
in conversation. **No migration.** The owner approved the screens in a live
local preview on 2026-12-10. Local evidence only: no hosted site or data was
touched, and nothing was deployed.

## What changed

- **Unit names, never codes.** Staff recipe cards and the Staff count screen
  showed unit codes such as "fl_oz_us". They now show "fl oz", "oz", "tsp" and
  so on, as the manager screens do.
- **Pumps first** (the owner's choice). When a product has its own measure set
  in its stock setup ("Measured with a pump or scoop?", for example 1 pump =
  ¼ fl oz), Staff recipe cards show that measure first and the amount as written
  smaller beneath: **2 pumps** over "0.5 fl oz". A recipe written in pumps shows
  the pumps, with the everyday amount (US or metric, the café's choice) beneath.
  Whole quarters show as ¼, ½ and ¾ ("1½ pumps"); other amounts keep up to two
  decimals, so nothing is rounded away. Grams and other measures of a different
  kind are shown as written.
- **Containers first on the Staff stock list.** "2½ bottles" or "about 1½ bags",
  with the everyday amount smaller beneath, exactly as on the manager's stock
  list. Products without a container size show the everyday amount.
- **Base recipe only.** Staff cards show the base recipe, not option sets (milk
  or syrup choices); the owner confirmed this is fine.
- **No prices.** The wording uses the stock records and recipes Staff already
  receive (decision 0013, S4a); no new data is sent.

Files: [`staff-amounts.ts`](../src/lib/staff-amounts.ts) (new), the Staff screen
(`employee-workspace.tsx`, `staff-home.css`) and the Staff count's unit label
(`staff-stock-count.tsx`). Existing colours and sizes only.

**Compatibility and rollback.** Display only: nothing stored changes, and no
route or contract changes. Rolling back restores the old wording.

## Verification

| Check | Result |
| --- | --- |
| `node tests/staff-amounts.mjs` (new) | Passed |
| `staff-counts`, `unit-preferences`, `session-levels` | Passed |
| Deliberate breakages | 8 of 9 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (225 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

The test ([`tests/staff-amounts.mjs`](../tests/staff-amounts.mjs)) covers unit
names for every everyday unit, words from older recipes, pumps from fl oz and
mL, recipes written in pumps (US and metric), ¼, ½, 1, 1½ and non-quarter
amounts, a "scoop", a measure of another kind, another product's pump, and stock
with and without containers, including "about" and zero.

**Deliberate breakages, each caught, then restored:** pumps not shown first;
recipes written in pumps not recognised; unit codes shown; no quarters;
quarters rounded too loosely; no amount beneath the pumps; stock without
containers; always plural. A ninth, letting a measure of another kind be
converted, changed nothing, because the conversion fails and the amount is
shown as written.

**Browser check.** On this computer's local preview, as Staff in a fictional
café with made-up stock (two syrups with ¼ fl oz pumps) and three recipes. The
Playwright MCP browser can't start here (it is set to Google Chrome, which isn't
installed), so the check used `playwright-core` with its own Chromium, at
tablet (1024 px) and phone (390 px) sizes:
- Vanilla latte (½ fl oz of syrup): "2 pumps" over "0.5 fl oz". Caramel oat
  latte (written as 3 pumps): "3 pumps" over "0.75 fl oz". Chai latte: "6 fl oz".
- Stock: "2½ bottles · 63.5 fl oz", "3½ gallons · 448 fl oz", "about 1½ bags ·
  7.5 lb", "5 cartons · 160 fl oz".
- No unit codes, no prices, no sideways scrolling and no page errors.

## Not done here

- **Counting part bottles** (¼, ½, ¾ left) on the Staff count is step 2.
- **Pump sizes** are set per product by a manager or the owner; products without
  one show fl oz.
