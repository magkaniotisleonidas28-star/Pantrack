# Decision: supplier invoices

- Status: accepted by the owner on 2026-12-08; implementation in steps;
  amended by the owner on 2026-12-10 (reading has no switch; see the end)
- Date: 2026-12-08
- Roadmap: step R4 ([plan](../STOCK_LEVELS_AND_ALERTS_ROADMAP.md#r4--supplier-invoices))
- Builds on: recording deliveries, product costs (C1), photo waste suggestions
  ([decision 0010](0010-photo-waste-suggestions.md)) and the café account
  levels ([decision 0013](0013-cafe-account-and-pins.md))

## Context

A café pays its suppliers from invoices, but Pantrack never sees them. A price
rise, or a charge for something that didn't arrive, is noticed only if someone
checks each invoice by hand. The R4 outline (agreed 2026-11-20) was: store each
invoice, let an AI read its lines and prices with a person confirming, and
compare what was delivered with what was charged.

The café's invoices arrive in every way: on paper with the delivery, as an
emailed PDF, and downloaded from a supplier's website (such as Amazon or
WebstaurantStore). Most orders are placed by phone or on a supplier's website,
not in Pantrack (ordering in Pantrack is still a preview).

## Decisions (owner, 2026-12-08)

1. **Photo or file.** An invoice is added by taking photos (one per page) or
   uploading a PDF or image file. This covers paper, emailed and downloaded
   invoices. Forwarding by email and direct feeds from suppliers come later.
2. **Attached to the delivery, not the order.** An invoice belongs to one
   supplier and one delivery day. Pantrack links it to the deliveries of those
   products recorded that day, so it works however the order was placed.
3. **Staff, managers and the owner can add and see invoices, prices
   included.** This is the one exception to "Staff see no prices" (decision
   0013); everything else stays without prices for Staff. **Confirming** an
   invoice, which can change product costs, is for managers and the owner.
4. **Kept for 7 years,** counted from the invoice date, then removed
   automatically. Seven years is a common safe choice for business records;
   the café's accountant can confirm it.
5. **AI reads the lines and prices,** under a **$10 a month** cap per café,
   **off until the owner turns it on**. A person always checks and confirms
   what was read; a reading is never saved as a record on its own. Expected
   cost is roughly a cent a page, so a typical café should spend well under $1
   a month; the real cost is measured before the paid reader is accepted.
6. **Confirming updates costs in one step.** The confirm screen lists each
   price that differs from the product's current price, all ticked. Confirming
   saves the invoice and updates the ticked prices; a manager can untick any
   they don't want.
7. **Pantrack points out four problems** when it compares the invoice with the
   deliveries recorded that day (the owner asked for a recommendation and
   accepted all four):
   - **Price went up:** higher than the price Pantrack has for the product.
   - **Billed more than arrived:** the invoice charges for more than the
     delivery recorded, or for a product with no delivery recorded that day.
   - **Different item:** a line Pantrack can't match to one of the café's
     products. It waits for a person to match it, or to mark it as "not stock"
     (such as a delivery fee or deposit). Pantrack never guesses.
   - **Doesn't add up:** quantity × price differs from the line total, or the
     lines don't add up to the invoice total. This also catches a misread
     number.

## How it works for the café

1. Whoever is there when a delivery arrives adds the invoice: photos of each
   page, or a file, and the supplier. The date is the delivery day. Recording
   the delivery itself works as it does now.
2. If AI reading is on, the lines and prices are filled in a few seconds later.
   Otherwise the invoice is stored and lines can be typed in.
3. Unconfirmed invoices show up for managers and the owner as a task.
4. A manager checks the lines against the photo, sorts out anything flagged,
   and confirms. Ticked price changes update the product costs.

## Safeguards

- **Private files.** Invoice files are kept in private storage, never at a
  public link, and only for the café they belong to. Photos are resized and
  re-encoded on the device first, which removes hidden location data. Files
  have a size and page limit.
- **Text on an invoice is content, never instructions.** The AI only picks
  from the café's own products and fills in a form; anything it can't match is
  held for a person.
- **The server decides who may do what:** every level adds and views invoices;
  managers and the owner confirm and change costs; managers and the owner can
  remove an unconfirmed invoice added by mistake; only the owner turns AI
  reading on or off and sees its spending. Tests cover each level, signed-out
  requests and another café.
- **Retries are safe.** Adding the same invoice twice, or a repeated confirm,
  doesn't make a second invoice or a second price change.
- **Costs change only through the normal product save,** with its history,
  and only for ticked lines a manager or the owner confirmed.
- **The cap is checked on the server before every paid reading.** Once it's
  reached, reading stops until next month; adding and typing still work.
- **Built against a fake reader first.** Nothing paid or external runs during
  development. Each paid test run needs the owner's fresh, explicit go-ahead,
  using the same OpenAI account as photo waste (a separate key is
  recommended).

## Consequences

- Staff will see what the café pays suppliers, including on the shared café
  tablet. The owner chose this knowingly; it can be narrowed later without
  losing any invoices.
- Storing invoices for 7 years adds file storage to the hosted site, which
  needs a private storage area set up before a hosted trial.
- Reading adds a small per-use cost and depends on an outside AI service,
  bounded by the cap and the off switch.

## Later

- Forwarding invoices to a Pantrack email address, once the domain and email
  service are set up.
- Electronic invoices straight from suppliers that offer them (for example
  Amazon Business, once its account is verified).
- Recording a delivery straight from a confirmed invoice, instead of
  separately: the owner chose it on 2026-12-10, planned as step R4h (a person
  checks the amounts before stock changes).

## Amendment: reading is always on — 2026-12-10

On seeing the preview, the owner asked for no on/off switch: "invoice reading
should be automatically turned on". Reading now runs wherever a reader is set
up on the server, under the same **$10 a month** cap per café, checked on the
server before every reading; once reached, reading stops until next month and
typing still works. This replaces "off until the owner turns it on" (5) and
"only the owner turns AI reading on or off and sees its spending"
(Safeguards). The server's reader setting is what stops reading altogether.

Later the same day the owner asked to hide spending from the app, since people
can't act on it: **no screen shows what reading costs**, not even to the owner;
Pantrack's developers track it (each reading's tokens and cost are recorded).
At the cap an invoice just says "Reading is paused until next month. Type the
lines in."

The owner also chose when it reads: **the first time a manager or the owner
opens an invoice** that has no lines, not as soon as it's added, so an invoice
removed as a mistake costs nothing. Opening it again shows that reading instead
of paying for another; **Read lines** reads again. A person still checks and
saves every reading.
