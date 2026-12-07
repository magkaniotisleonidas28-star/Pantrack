# Sales page cleanup — local evidence

Recorded: 2026-12-07. Branch: `workstream-c/sales-cleanup`, based on `main` at
the merge of PR #113. Part of step 4 of the 2026-11-28 product review, "Clean
up Sales and the menu; hide unfinished pages", which the owner agreed. This is
the Sales part; the side menu and hiding "coming soon" pages follow separately.
Local evidence only; the owner reviews the screens before merging.

## Before

The review found Sales "the weakest page". With exact stock on, it opened on a
form titled "Sales & exceptions" asking for a "Unique reference" and a
"Manager-confirmed occurrence time", then a "Manager action reason" box and a
table of internal states (`applied`, `held`), source codes, "revision 2" and
reasons such as `unknown_item`. Pending corrections showed product IDs and
amounts in millionths of a gram. With Clover connected, the form is rarely
needed.

## What changed

- **Needs your attention first** ([screen](../src/components/workspace/sales-exceptions.tsx)).
  Managers and the owner see, as cards: paused sales, sales that didn't finish,
  a sale that arrived twice with different details, and stock corrections to
  confirm. Each says what happened and what to do next in plain words, next to
  its buttons: **Try again**, **Dismiss**, **Check**, **Confirm time** (with a
  time picker only where the time needs confirming) and **Confirm correction**.
  When there's nothing: "Every sale is taken care of."
- **Recent sales** in plain rows: where it came from ("Clover order
  4H2AW0KE5DR9G", "Entered by hand: Monday market", "Register file: …"), when,
  "changed in Clover" for a later revision, and its result ("Taken off stock",
  "Paused: An item isn't linked to a recipe", "Nothing to take: only Not tracked
  items", "Dismissed: nothing taken"). The 10 latest show, with **Show all**.
  **Correct stock** starts a correction for a sale (it was "Request
  correction"). Sales history uses the same rows.
- **Enter sales by hand** is behind a button, with "A name for these sales",
  "When they were sold", "Add an item" and "Or load a register file".
- **Corrections** name the product and show g, mL or each, converted back
  exactly when confirmed. Amounts typed in are kept if the list reloads after
  another action (the first browser run found they were reset).
- **Owner only:** dismissed sales sit in a closed "Dismissed sales" section,
  with **Take off stock** and a note that it uses today's recipes and counts.
- **Words** ([labels](../src/lib/sales-hold-labels.ts)): every pause reason the
  server gives, each sale state, a next step per reason and where a sale came
  from. A reason Pantrack has no words for reads "Needs a manager to check it".
- **Same requests as before:** each button sends the same action to the same
  route; the review note is the former default, "Reviewed by manager". No
  server change and no migration.

## Tests

- [`tests/sale-words.mjs`](../tests/sale-words.mjs) (new): no pause reason,
  next step or result contains an internal code; repeated reasons show once;
  each state's words and colour; where a sale came from.
- [`tests/clover-unreadable-orders.mjs`](../tests/clover-unreadable-orders.mjs):
  `unknown_item` now reads "An item isn't linked to a recipe".
- [`pnpm sales:check`](../scripts/sales-page-check.mjs) (new) on the built site,
  with a fixed example of each kind of sale in place of the sales list: five
  attention cards with their words; the correction shows Whole milk and 250 mL;
  recent rows in words; no internal code, "revision", "Unique reference",
  "occurrence", "exact inventory", "atomically" or "Replay" anywhere on the
  page; Try again, Check, Dismiss and Confirm correction (125.5 mL sent as
  125500000) send the same requests as before; hand entry hidden until asked
  for; dismissed sales for the owner; Sales history; no sideways scrolling on a
  phone; no page errors.

## Results

All run in this worktree on 2026-12-07 with the change staged and unchanged
during the run, all passing on the first full run:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (210 test suites) |
| `pnpm db:check` | passed |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (no new migration) |
| `pnpm test:local` | passed |
| `pnpm a8:check:browser` | passed |
| `pnpm headers:check` | passed |
| `pnpm addresses:check` | passed |
| `pnpm products:check` | passed |
| `pnpm access:check` | passed |
| `pnpm switch:check` | passed |
| `pnpm sales:check` | passed |

## Local preview follow-up

On a local preview with real sales made through the app (2026-12-07), sales
timed before their recipe existed were paused with `recipe_version_not_found`,
which the page called "The recipe it was linked to has changed". The server
gives that reason when no recipe covered the time of the sale, so it now reads
"Sold before its recipe was set up", with the next step "Recipes only count for
sales after they were set up. Dismiss it, or enter the sale by hand if its
stock should come off." [`tests/sale-words.mjs`](../tests/sale-words.mjs)
checks both. After this change `pnpm typecheck`, `pnpm test` (210 test suites),
`pnpm build` and `pnpm sales:check` were run again and passed.

## Owner feedback on the preview, round 1

The owner found the page hard to follow and too wordy in places, for example
"Recipes only count for sales after they were set up. Dismiss it, or enter the
sale by hand if its stock should come off." Changes:

- One line at the top says what the page is: "Each sale takes its recipe's
  ingredients off stock. Paused sales take nothing until they're sorted out."
- Each card is the sale's name, then where it came from and when ("By hand ·
  Mon, Dec 7, 2:53 PM"), then the reason in bold, then a hint of a few words
  ("Dismiss, or enter it again by hand."). Hints are at most 12 words.
- **Try again** is shown only where fixing something can help, not for a sale
  made before its recipe, before a later count, with its time to confirm, with
  a missing choice or unreadable from Clover.
- Paused sales aren't repeated under Recent sales.
- Shorter wording throughout ("Nothing to sort out.", "For sales not in
  Clover.", "Use a new name each time.").

The tests check the hint length, when Try again shows, that paused sales
aren't listed twice, and the new card wording. Full results are in the table
above, from the run after this round.

## Not covered here

- What was in each sale (items and options) isn't shown yet; the sales list
  from the server doesn't include it.
- The list shows the 50 latest sales, as before.
- The side menu and "coming soon" pages: next.
