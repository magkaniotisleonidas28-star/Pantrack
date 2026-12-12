# Mark all other Clover items Not tracked — design

Approved by the owner in conversation on 2026-12-12. Builds on decision 0012
(Not tracked items) and decision 0018 (pilot sales import).

## Why

The pilot café runs a small test: 18 Clover items (9 drinks in two sizes) are
linked to recipes; the rest of the menu is not. An order with any unlinked,
unmarked item pauses as a whole, so on the first morning 37 of 39 orders paused
and nothing came off stock. Marking each of the other items Not tracked one at a
time, as they appear, is slow. The owner wants one button.

## Goals

- One press marks every Clover menu **item** that isn't linked to a recipe as
  Not tracked, before or after sales have paused.
- Linked items keep coming off stock. Paused sales waiting only on newly marked
  items show as ready to try again (existing banner).

## Non-goals and anti-goals

- **Options are never marked in bulk.** A Not tracked option applies on every
  item, so marking oat milk by accident would silently lose stock on test drinks.
- No automatic retry of paused sales; the existing "try again" stays.
- No "undo all"; each mark stays undoable on its own, as today.
- Items added to Clover later are not pre-marked; they still pause, so nothing
  new is skipped silently.

## Approaches

- **A. Whole Clover menu, any time (chosen by the owner).** The server reads the
  Clover menu and marks every unlinked item. Works before Start, so nothing
  pauses for those items, and also clears sales already paused.
- **B. Only items in the paused list.** Simpler, but sales pause first and the
  owner presses again as new items sell.

## Design

- **Server (`/api/clover/not-tracked`, owners and managers):**
  - `countUnlinkedItems`: reads the Clover menu (pages of 100, up to 10 pages)
    and returns how many items would be marked, how many are linked and how
    many are already marked. Changes nothing.
  - `markUnlinkedItems`: reads the menu again itself (never trusts a list from
    the browser), then marks every item that is not linked and not already
    marked, in a fixed number of database statements (a set-based insert, not
    one query per item, so it stays inside D1's per-request query limit). Each
    new mark gets the usual change-log row with who and when. Repeating it
    changes nothing. Returns how many were marked.
  - If the menu has more than 1,000 items, or Clover can't be read, it marks
    nothing and says so.
- **Screen:** a **Mark all others Not tracked** button in the Clover screen's
  Sales import section and at the top of the **Sort them out** list. Pressing it
  first fetches the counts, then asks: "Mark 120 Clover items Not tracked? Your
  18 linked items keep coming off stock." After marking, a short notice gives
  the count, and the Clover items view reloads.
- **Hidden and deleted Clover items** are skipped, as in the existing menu read.

## Left to the builder

Exact wording within the concise-text rule, the batch shape, and test layout.
