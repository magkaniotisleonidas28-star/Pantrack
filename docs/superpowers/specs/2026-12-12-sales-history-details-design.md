# Clearer Sales history — design

Approved by the owner in conversation on 2026-12-12 (option B: items and the
amounts taken). Second of two changes released together to the pilot, after
"Mark all others Not tracked".

## Why

On the pilot's first morning the owner couldn't tell what was sold ("Clover
order 2PMA5WM8KTGBM"), how many sales came in, or whether anything came off
stock. Replaced copies looked like duplicates, and **Show all** under Recent
sales did nothing.

## Goals

- A summary: "Today: 39 sales · 2 taken off stock · 37 paused". Each order
  counts once; replaced copies are ignored; today is the café's day (browser).
- Each sale is named by its items (up to three, then "+N more"), with the time
  and Clover order code beneath. The "changed in Clover" label goes. Replaced
  copies are not listed.
- Tap a sale: each item and option with **Taken off stock**, **Linked · not
  taken yet**, **Not tracked** or **Waiting for a link**; for a sale that came
  off stock, the amounts each product lost, in the café's units.
- **Show more** loads 50 older sales at a time. **Show all** under Recent sales
  only appears when it adds something.

## Non-goals

- No change to how sales come off stock, to permissions, or to the database.
- Staff keep today's minimal view (time and result only).
- Names are not fetched from Clover on page load.

## Approaches

- **Names from what Pantrack already knows (chosen, my call):** linked items use
  recipe names (the version used, for sales that came off stock), options use
  recipe option names, other items use the Clover name saved with their Not
  tracked mark; anything else shows "Clover item CODE". No Clover requests.
- Ask Clover for names on each page load: slower, costs Clover requests.
- Save names with each sale: needs a migration and changes stored events.

## Design

- **Server:** `src/lib/d1-sales-history.ts` reads a page of sales (newest
  received first, replaced copies left out, cursor `before`), their saved
  stock result (`inventory_consumption_applications.result_json`: recipe per
  line and product amounts) and, for paused sales, each line's link status with
  the same rules as sales processing. Bulk lookups keep the number of queries
  fixed apart from one lookup per distinct option on paused sales.
- **API:** `GET /api/sales/events?view=history` (owners and managers) returns
  `{ sales, nextBefore, today, measurementSystem }`. The default GET adds a
  `details` map for the events it returns. Staff responses are unchanged.
- **Screens:** the Sales history page uses the new view with the summary and
  **Show more**; Recent sales shows the same names and details and its **Show
  all** counts only what it can add.
