# Pantrack progress and milestone checklist

Updated: 2026-12-12 for a clearer Sales history and marking all other Clover items Not tracked.

**New look (2026-11-23):** you chose the Mercury-style design from the
preview, and it is built in four steps:
1. **The look:** a calmer style with pages on white panels, a modern font, a
   grouped menu that stays in view, and a tab bar at the bottom on phones
   ([record](UI_MERCURY_LOOK_LOCAL_EVIDENCE_20261123.md)).
2. **Home and stock:** a home page, and a stock list with coloured status
   labels and filter buttons
   ([record](UI_HOME_STOCK_LIST_LOCAL_EVIDENCE_20261123.md)).
3. **Shorter text** across the site, including the stock and recipe setup
   screens ([record](UI_SHORTER_WORDING_LOCAL_EVIDENCE_20261123.md)).
4. **One Suppliers page:** the two supplier pages are joined into one, with a
   list, a card and tabs
   ([record](UI_SUPPLIERS_PAGE_LOCAL_EVIDENCE_20261123.md)).

**A clearer Sales history (2026-12-12).** Each sale now shows what was sold,
and **Details** shows what it took off stock. The top of Sales history counts
today's sales, and copies Clover replaced no longer look like duplicates. You
approved it in the preview and asked to release it with the Mark all button
([record](SALES_HISTORY_DETAILS_LOCAL_EVIDENCE_20261212.md)).

**One button for the rest of the Clover menu (2026-12-12).** For your small
test, **Mark all others Not tracked** marks every Clover item you haven't linked,
so sales with them stop pausing. Options, like oat milk, are left for you to
decide. You approved it in the preview and asked to release it with the clearer
Sales history ([record](CLOVER_MARK_ALL_NOT_TRACKED_LOCAL_EVIDENCE_20261212.md)).

**Archived items are hidden (2026-12-12).** As you asked, archived items no
longer fill the Items list. A **Show archived** button at the bottom brings
them back when you want to look something up. They can't be deleted, because
past sales and costs still point at them. You approved it in the preview
([record](HIDE_ARCHIVED_ITEMS_LOCAL_EVIDENCE_20261212.md)).

**What to buy is part of New order (2026-12-11).** The last of your four
fixes. New order starts with a Suggested list: products that are out or
running low, how much to buy to fill them back up, and Add or Add all. What to
buy is gone from the menu, and old links to it open New order. You approved it
in the preview ([record](ORDER_SUGGESTIONS_LOCAL_EVIDENCE_20261211.md)).

**A simpler Add product (2026-12-11).** The third of your four fixes. The
first step starts empty with grey examples, asks how the product comes with
taps (Pantrack guesses bottle, carton or bag from the name), and has a list of
categories. Only the name, supplier and how it comes are required; the
supplier's code can wait, as you chose. You approved it in the preview
([record](ADD_PRODUCT_STEP1_LOCAL_EVIDENCE_20261211.md)). Next: What to buy
moves into New order.

**Staff count part bottles (2026-12-10).** The second of your four fixes.
When Staff count syrup, milk or beans, they type the full bottles (or cartons,
or bags) and tap how much of the open one is left: none, ¼, ½ or ¾, like the
manager count. You approved it in the preview
([record](STAFF_PART_BOTTLES_LOCAL_EVIDENCE_20261210.md)). Next: a simpler
first step when adding a product.

**Clearer units for Staff (2026-12-10).** The first of the four fixes you
asked for. Staff recipes and stock now say "fl oz" instead of "fl_oz_us".
Syrups with a pump size show pumps first ("2 pumps", with "0.5 fl oz" under
it), and Staff stock says "2½ bottles" like your own stock list. You approved
it in the preview ([record](STAFF_UNITS_LOCAL_EVIDENCE_20261210.md)). Next:
Staff counting part bottles (¼, ½, ¾ left).

**Adding stock from an invoice (2026-12-10).** As you asked, once an invoice is
confirmed, managers and the owner see an **Add to stock** box under it, with
each product's amount filled in from the invoice. You check the amounts, change
or untick any, and press add. Products already recorded that day, or counted
since, are skipped, so nothing is counted twice, and amounts Pantrack can't
work out exactly are left for the Stock page. Deliveries are dated on the
invoice's day, with use-by dates for products that keep a set number of days.
You approved the screen in the preview
([record](R4H_INVOICE_STOCK_LOCAL_EVIDENCE_20261210.md)). Next: trying real
invoices with you, once private storage is set up on the hosted site.

**Old invoices removed after seven years (2026-12-10).** As you decided, each
invoice is kept for seven years from its delivery day (the "kept until" date on
it), then Pantrack removes it automatically: its pictures or PDF, its lines and
its confirmation. The product costs it changed stay. Each removal is noted in a
small record (no amounts or names), and the database refuses to remove an
invoice early or without that note. It runs with the background job that
already runs every 15 minutes. Nothing real can be removed before late 2032
([record](R4F_INVOICE_REMOVAL_LOCAL_EVIDENCE_20261210.md)). Next: adding stock
from a confirmed invoice.

**The real invoice reader (2026-12-10).** Pantrack can now read invoices with
your OpenAI account, as soon as you add a key for it
([setup](INVOICE_READING_OPENAI_SETUP.md)). It sends the invoice's pages and
your products' names and units, nothing else, and OpenAI is asked not to keep
them. Before sending, Pantrack works out the most the reading could cost; it
never sends one that could cost more than 10 cents (a one-page photo costs
about a cent). A PDF it can't count the pages of is left for typing, at no cost.
As you asked, no screen shows what reading costs; Pantrack's developers keep
track of it, and at the limit an invoice just says reading is paused until next
month ([record](R4E_INVOICE_READER_OPENAI_LOCAL_EVIDENCE_20261210.md)). In the
paid test you authorized, on the test computer, it read 4 made-up invoices
(two photos and two PDFs, 30 lines). It got every amount and total right, in
about 3 seconds each, for about 1.4 cents in all. Real invoices come in your
trial later.

**Invoices that read themselves (2026-12-10).** The first time a manager or
you open an invoice with no lines, Pantrack reads it and fills in the lines for
a person to check. Opening it again shows that reading, so it isn't paid for
twice; **Read lines** reads it again. As you asked, there's no on/off switch:
reading is on, with a **$10 a month** limit per café checked before every
reading. At the limit, reading stops until next month and typing still works
([record](R4E_INVOICE_READING_CAP_LOCAL_EVIDENCE_20261210.md)). For now it uses
the pretend reader on the test computer. Next: the real reader on your OpenAI
account. Also planned, as you asked: adding stock from a confirmed invoice,
with a person checking the amounts first.

**Invoices that update your prices (2026-12-10).** Before you confirm an
invoice, Pantrack now compares it with your prices and with what was recorded
as delivered that day. It flags **Price went up** and **Billed more than
arrived** (for example "1 of 2 arrived"), and asks "Confirm anyway?" for the
second. Confirming lists the prices that changed, all ticked; untick any you
don't want, and the rest are updated, with a record of each change. Products
you don't count in stock skip the delivery check. Deliveries are still recorded
on their own, as before
([record](R4D_INVOICE_COSTS_LOCAL_EVIDENCE_20261210.md)). Next: turning on the
real invoice reader, with your $10 a month cap.

**Checking and confirming invoices (2026-12-10).** An opened invoice now shows
its lines and prices. Managers and you fill them in by pressing **Read lines**
(for now a pretend reader on the test computer; the real one comes later and
stays off until you turn it on) or by typing, and match each line to a product,
or mark it **Not stock** for fees and tax. Pantrack points out a **Different
item** (sort it before confirming) and when it **Doesn't add up** (you can
confirm anyway). Staff see the lines but can't change them. Home shows **Check
2 invoices** when some are waiting
([record](R4C_INVOICE_LINES_LOCAL_EVIDENCE_20261210.md)). Next: comparing with
what was delivered and updating your prices when you confirm.

**Adding and viewing invoices (2026-12-09).** There is now an **Invoices**
page in the menu, and an **Invoices** tile on the Staff tablet with a big **Add
invoice** button: take a photo of each page, or choose a PDF, pick the supplier
and the delivery day. Everyone can open the pages; managers and you can remove
one added by mistake. Nothing is read by AI yet, and invoices stay off on the
hosted site until you approve setting up private storage for the files
([record](R4B_ADD_VIEW_INVOICES_LOCAL_EVIDENCE_20261209.md)). Next: the lines
and prices screen, with a pretend reader first.

**Supplier invoices planned (2026-12-08).** You chose: take photos of an
invoice or upload its file, attached to that day's delivery from the supplier;
Staff, managers and you can add and see invoices, prices included, and managers
and you confirm them; kept for 7 years; AI fills in the lines and prices (up to
$10 a month, off until you turn it on, always checked by a person); confirming
updates the prices you leave ticked; Pantrack points out price rises, being
billed for more than arrived, items it can't match, and totals that don't add
up ([decision](decisions/0017-supplier-invoices.md)). Next: adding and viewing
invoices.

**Use first / Throw out on the tablet (2026-12-08).** Staff now see a short
list above the tablet's tiles: what has **Expired**, with a **Throw out** button
that records it as waste, and what to **Use first** in the next 2 days
([record](R3D_TABLET_EXPIRY_LOCAL_EVIDENCE_20261208.md)). Expiry dates are now
done. Next: supplier invoices, starting with your choices.

**Expiry reminders (2026-12-08).** Alerts on Home now say **Use soon** 2 days
before a delivery's date and **Expired** from the date, with how much is
probably left (Pantrack assumes the oldest is used first). **Record waste**
fills in that amount, which you can change; once saved, the reminder goes away
([record](R3C_EXPIRY_REMINDERS_LOCAL_EVIDENCE_20261208.md)). Next: the same list
for Staff on the tablet.

**Delivery dates (2026-12-08).** In a product's panel, managers and you can
set **Keeps for N days**; other products say "Not tracked". Receiving such a
product now shows its **Use by** date (the delivery day + N), or you can type
the date on the package. Each delivery keeps its own date
([record](R3B_DELIVERY_DATES_LOCAL_EVIDENCE_20261208.md)). Next: "Use soon" and
"Expired" reminders in Alerts.

**Expiry dates planned (2026-12-08).** You chose: only products you mark
"Keeps for N days" get dates, worked out from each delivery (or the printed
date typed in); a "Use soon" reminder 2 days before and "Expired" on the day,
with one tap to record it as waste; seen by managers and you in Alerts, and by
Staff on the tablet ([decision](decisions/0016-expiry-dates.md)). Then supplier
invoices.

**Alerts on Home (2026-12-08).** Managers and you now see an Alerts box on
Home, with a count beside Home in the menu: things your team reported as run
out, things that will probably run out before a delivery could arrive
(Urgent), and things to add to the next order (Running low), such as "Oat milk
· Will probably run out by tomorrow". The 5 most pressing show first, with
"Show all" for the rest
([record](R2B_ALERTS_LIST_LOCAL_EVIDENCE_20261208.md)). Next: the daily email,
once the domain and an email service are set up.

**Alerts planned (2026-12-07).** You chose alerts inside Pantrack first, for
products that will probably run out before a delivery could arrive and for "We
ran out" reports, seen by managers and you
([decision](decisions/0015-stock-alerts.md)). A daily email follows once the
domain and an email service are set up.

**Cost and profit per item, costs step 3 (2026-12-07).** Recipes now show what
each drink costs to make, what it sells for and your margin, such as a latte
costing $0.87 and selling for $4.50. Prices come from Clover when the item is
linked, or you type them in
([record](COSTS_C3_ITEM_COST_PROFIT_LOCAL_EVIDENCE_20261207.md)). Next: alerts.

**Stock value and waste cost, costs step 2 (2026-12-07).** Home now shows what
your stock is worth and what the last week's waste cost, in a "Stock & waste"
box. The Waste page shows the week's waste cost too
([record](COSTS_C2_STOCK_WASTE_VALUE_LOCAL_EVIDENCE_20261207.md)). Next: cost
and profit per drink.

**Ingredient costs, costs step 1 (2026-12-07).** Each product now shows what
one unit costs, such as milk at $6.00 per gallon, worked out from its price and
pack. If Pantrack can't read the pack, it asks you once how much is in a case
([record](COSTS_C1_INGREDIENT_COST_LOCAL_EVIDENCE_20261207.md)). Next: stock
value and waste cost.

**New order shows what's in stock (2026-12-07).** While ordering, each product
shows how much is on the shelf and whether it's running low
([record](ORDER_SHOWS_STOCK_LOCAL_EVIDENCE_20261207.md)). Next: costs.

**Products and Stock as one page (2026-12-07).** Stock now lists every product
with its supplier, pack and price. Tap one to count it, receive a delivery,
change its details or remove it. Add product is two quick steps, and the second
reuses the pack you typed in the first. Suppliers are picked from your list
([record](PRODUCTS_STOCK_COMBINED_LOCAL_EVIDENCE_20261207.md)).

**Side menu grouped by job (2026-12-07).** Everything about your products is
under Inventory (Stock, Products, Recipes, Usage, Count history), and
everything about ordering is under Buying, including "What to buy". "Coming
soon" items are gone from the menu
([record](MENU_CLEANUP_LOCAL_EVIDENCE_20261207.md)).

**Sales page cleanup (2026-12-07).** Sales now opens on "Needs your
attention": paused sales and anything else to check, each saying what to do.
Below that, recent sales in plain words, such as "Taken off stock" or "Paused:
An item isn't linked to a recipe". The technical form is gone; entering sales
by hand is behind a button
([record](SALES_PAGE_CLEANUP_LOCAL_EVIDENCE_20261207.md)).

**Pilot setup guide, step P6 (2026-12-07).** A step-by-step checklist for
setting up the pilot café, from the café account and tablet to products,
recipes and Clover, with daily checks and how to pause
([guide](PILOT_SETUP_GUIDE.md)). Try it once on the test café and tell me what
was unclear.

**Switching over, step 6 (2026-12-07).** One switch now turns on "one account
per café". With it on, a café without PINs is asked to set them up when you
next sign in, and it can't be skipped. Invitations for separate accounts are
turned off and hidden. Nothing is deleted, so turning the switch off puts
things back as they were. It takes effect on the development and pilot sites
at their next release
([record](CAFE_SWITCH_OVER_S6_LOCAL_EVIDENCE_20261207.md)).

**Count flags and undo, step 5b (2026-12-07).** When staff save a count after
"Are you sure?", your Home shows it under "Counts to check": what they counted,
what Pantrack expected, and who it was. Tap "Looks right" to keep it, or Undo.
You can also undo the latest count of any product from Inventory → Activity;
stock goes back to before that count, and both stay in the history
([record](COUNT_REVIEW_S5B_LOCAL_EVIDENCE_20261207.md)).

**Staff counting, step 5a (2026-12-07).** On the tablet, Stock now has a Count
button on each product. Staff tap their name once, type what's on the shelf
(full cases plus loose ones), and save; no manager approval. If the number is
far from what Pantrack expected, it asks "Are you sure?" first. Next: a flag on
your Home for those counts, and undo
([record](STAFF_COUNTS_S5A_LOCAL_EVIDENCE_20261207.md)).

**Staff tablet screens, step 4c (2026-12-07).** At Staff level the tablet now
shows big buttons: Record waste, We ran out, Count a delivery, Recipes and
Stock. Before recording, it asks "Who's this?" with big name buttons and Skip.
Recipes and Stock are easy to search and never show prices
([record](STAFF_TABLET_S4C_EVIDENCE_20261207.md)).

**Staff names, step 4b (2026-12-07).** A new Settings page, Staff names, where
managers and you add or remove names, and you can switch names off. Pantrack now
notes who recorded each waste entry, run-out and delivery count, from which
device and at which level, and lists recent ones there. The tablet's "Who's
this?" buttons come with the tablet screens next
([record](STAFF_NAMES_S4B_LOCAL_EVIDENCE_20261207.md)).

**No prices for Staff, step 4a (2026-12-06).** At Staff level, Pantrack no
longer sends product prices at all, so they can't be found even by someone
looking behind the screen. Reorder suggestions, which carry price estimates,
are for managers and the owner only
([record](STAFF_NO_PRICES_S4A_LOCAL_EVIDENCE_20261206.md)).

**Forgotten Owner PIN, step 3b (2026-12-06).** "Forgot the Owner PIN?" emails
a link to the café's own email address. Opening it lets you choose a new Owner
PIN in that browser, once, within 15 minutes. Knowing the password isn't
enough. For the email to work you set one Supabase email template
([record](CAFE_PIN_RESET_S3B_LOCAL_EVIDENCE_20261206.md)).

**Café sign-in screens, step 3a (2026-12-06).** You approved these on the
development site. After signing in with the café password you set the café
PINs and choose "Café tablet" or "My own phone or laptop". A PIN pad in the top
bar opens Manager or Owner; Lock, or leaving it alone, goes back to Staff. The
new Devices & PINs page shows signed-in devices, lets you disconnect them and
change PINs, and tells you about wrong-PIN pauses
([record](CAFE_SCREENS_S3A_LOCAL_EVIDENCE_20261206.md)). Next: resetting a
forgotten Owner PIN by email.

**Café PINs, step 2b (2026-12-04).** The café can now have a Manager PIN and
an Owner PIN. Typing one on a café device opens Manager or Owner for that
device, until it's left alone for 5 minutes (tablet) or 15 (your own device).
Wrong guesses pause that device, and too many across the café pause PIN entry
everywhere for a while. Once a café has PINs, the password alone only opens
Staff there, because managers will know it. No screens yet; they come next
([record](CAFE_PINS_S2B_LOCAL_EVIDENCE_20261204.md)).

**Café devices, step 2a (2026-12-03).** Pantrack can now set up a café tablet
or your own phone or laptop so it stays signed in, at Staff level, for one
café. You can disconnect any device; it also ends after 30 days unused or when
the café password changes. There are no screens for this yet; they come with
the sign-in screens in step 3
([record](CAFE_DEVICES_S2A_LOCAL_EVIDENCE_20261203.md)).

**Café account levels, step 1 (2026-12-03).** The server now knows three
levels: Staff, Manager and Owner. Whatever an account is allowed in a café, a
Staff-level sign-in can only do staff things, and only an Owner-level sign-in
can change spending limits or approve an order over them. Nothing looks
different yet: until PINs come in the next step, every sign-in counts as Owner
([record](CAFE_LEVELS_S1_LOCAL_EVIDENCE_20261203.md)).

**Removing products (2026-12-02).** Product catalog now has a Remove button on
each product and a "Remove sample products" button for the 12 examples. A
removed product disappears from ordering, stock, waste and supplier lists, but
past records keep it, and you can bring it back from Removed products.
Pantrack won't remove a product a recipe still uses and says which recipe
([record](PRODUCT_REMOVAL_LOCAL_EVIDENCE_20261202.md)).

**Page addresses (2026-11-30).** Each page now has its own address. Refreshing
keeps your place, the back button goes to the page before, and an unfinished
order is still there when you return
([record](PAGE_ADDRESSES_LOCAL_EVIDENCE_20261130.md)).

**Browser protections (2026-11-30).** Pantrack now tells browsers to run only
its own code, to refuse being shown inside another website, and to always use
a secure connection
([record](SECURITY_HEADERS_LOCAL_EVIDENCE_20261130.md)). Nothing looks
different.

**Everyday use (2026-11-29).** After a single latte, Pantrack claimed 21 lb of
espresso a day. It now waits for a week of records before giving a daily
figure, and says how many days it has so far
([record](EVERYDAY_USE_MINIMUM_LOCAL_EVIDENCE_20261129.md)).

**Café account and PINs (approved 2026-11-29).** One account per café, with
PINs for managers and the owner, in place of inviting each person
([decision](decisions/0013-cafe-account-and-pins.md),
[steps](CAFE_ACCOUNT_ROADMAP.md)). Nothing is built yet.

**Clover busy-period re-test (2026-11-28).** The earlier fixes are on the
development site.
- **What worked:** the Cloudflare limit problem is gone.
- **What went wrong:** after 52 more test sales, Pantrack stopped reading,
  because Clover groups orders by the second and answered one kind of request
  wrongly. Nothing was counted twice, and sync is off again.
- **The fix:** it is on the development site
  ([record](CLOVER_SAME_SECOND_PAGING_EVIDENCE_20261128.md)).
- **Second re-test: passed.** All 112 waiting test sales came in, each once,
  in six checks. Sync is off again
  ([record](CLOVER_P5_SANDBOX_SESSION_20261126.md#busy-period-re-tests--2026-11-28)).

**Clover sandbox test written up (2026-11-27).** The
[record](CLOVER_P5_SANDBOX_SESSION_20261126.md) lists each sale you tried
in Clover's test café, what Pantrack should have done and what it did. Most
cases worked first time. The three problems found are fixed. The busy-period
test was repeated on 2026-11-28 and passed, above.

**Clover item names (2026-11-27).** In the sandbox test, **Sort them out**
once showed codes instead of item names, because Pantrack was busy checking
Clover for sales at that moment. Now it waits a few seconds for the check to
finish, and offers **Try again** if names still don't come
([record](CLOVER_NAME_LOOKUP_WAIT_LOCAL_EVIDENCE_20261127.md)).

**Clover refunds with a tip (2026-11-26).** In the sandbox test, refunding
a latte that had a tip asked you to review it, because Clover counts the tip
in the refund. Pantrack now takes the tip out first, so ordinary refunds go
through without asking
([record](CLOVER_REFUND_TIP_LOCAL_EVIDENCE_20261126.md)).

**Clover busy-period fix (2026-11-26).** In the test session with Clover's
sandbox:
- **The problem:** after about 46 sales in a burst, Pantrack's Clover check
  hit a Cloudflare limit and got stuck at the same spot each time.
- **The fix:** each check now does a safe amount and remembers how far it
  got, and the next check carries on.
- **Tested here:** a busy hour of 105 sales caught up in 6 checks, and each
  sale was counted once
  ([record](CLOVER_SYNC_BUDGET_LOCAL_EVIDENCE_20261126.md)).

**Clover fix P4 (2026-11-25): you're told if Clover access ends.**
- If the café removes Pantrack in Clover, or Clover stops letting Pantrack in,
  Pantrack stops reading sales.
- You see **"Clover access removed — reconnect"** on the Sales page, on Home
  and in Setup, with a **Reconnect** button.
- Your recipe links, Not tracked marks and sales history are all kept.
- Reconnecting the same Clover account carries on where it left off. A
  different Clover account can't be swapped in
  ([record](CLOVER_P4_ACCESS_REMOVED_LOCAL_EVIDENCE_20261125.md)).

**Clover fix P3 (2026-11-25): Pantrack checks Clover by itself.**
- Every 10 minutes Pantrack reads new Clover sales on its own, so you don't
  rely on Clover's notices or on pressing **Sync now**.
- If it falls behind, for example after a day offline, it catches up in one
  go.
- Two checks at once never count a sale twice, and a problem with one café
  doesn't stop the others.
- It stays off until Clover sync is switched on for the pilot, with your
  go-ahead ([record](CLOVER_P3_SCHEDULED_SYNC_LOCAL_EVIDENCE_20261125.md)).

**Clover fix P2 (2026-11-25): "Not tracked".**
- In the yellow banner on the Sales page, you or a manager can mark things
  Pantrack doesn't count, like gift cards, bottled drinks or "to go",
  **Not tracked**.
- Those lines then take nothing from stock, and the rest of the sale still
  does.
- Anything new that nobody has marked or linked still pauses, so nothing is
  skipped by accident.
- A "Not tracked" list shows who marked what and when, with **Undo**
  ([record](CLOVER_P2_NOT_TRACKED_LOCAL_EVIDENCE_20261125.md)).

**Clover fix P1 (2026-11-25): one odd sale can't stop the rest.**
- Before, a single sale Pantrack couldn't read stopped every later sale from
  coming in. That included an amount typed in at the register, something sold
  by weight, a huge order, or a refund that doesn't add up.
- Now that one sale is set aside as **paused**, with the reason in plain
  words, and everything after it keeps coming in.
- Nothing from the paused sale comes off stock. You check it in Clover, then
  dismiss it or record it by hand. If the order is fixed in Clover, Pantrack
  picks up the fixed version once
  ([record](CLOVER_P1_UNREADABLE_ORDERS_LOCAL_EVIDENCE_20261125.md)).

**Unlinked Clover items (2026-11-23):** the first idea from the shortlist.
- On the Sales page you can see when Pantrack last checked Clover.
- A yellow banner lists the Clover items that sales are stuck on, such as a
  new muffin nobody linked to a recipe yet. You can link each one right
  there.
- A green note tells you when stuck sales are ready to try again.
- Home shows the same reminder.

The "Not tracked" button for things like gift cards comes with the Clover fix
for it ([record](CLOVER_UNLINKED_BANNER_LOCAL_EVIDENCE_20261123.md)).

**Clover at the pilot café (planned, 2026-11-22):** Pantrack already works
with Clover's test system. Before a real café, four things get fixed:
- one unusual sale must never stop the rest from coming in;
- items you don't track (gift cards, "to go") can be marked **Not tracked**;
- Pantrack checks Clover by itself every 10 minutes;
- you're told clearly if the app is removed in Clover.

Then come a test session for real-café cases such as voids and sizes, and a
step-by-step setup guide. You apply to Clover for a developer account as an
individual and for a private live app, and Clover approves both. The pilot
runs on pilot.pantrack.app. Nothing goes live without your go-ahead
([plan](CLOVER_PILOT_CONNECTION_ROADMAP.md),
[decision](decisions/0012-clover-pilot-connection.md)).

**Stock you can trust, then alerts (planned, 2026-11-20):** your four ideas
are planned in this order:
- stock levels that allow for real-world inaccuracy;
- low-stock alerts;
- expiry reminders;
- invoices.

For the first, Pantrack will learn from your counts how much is really used,
including what never gets recorded. It will suggest each product's level from
that and from how often each supplier delivers, plus some spare. You accept or
ignore each suggestion. Anyone can tap "We just ran out", which helps Pantrack
learn. ([plan](STOCK_LEVELS_AND_ALERTS_ROADMAP.md),
[decision](decisions/0011-reliable-stock-levels.md)) The first part is built: Inventory → Usage &
accuracy shows how much of each product is really used, how much of that never
got recorded, and how close your last counts were to Pantrack's estimate. It
only shows information; nothing changes
([record](R1B_USAGE_ACCURACY_LOCAL_EVIDENCE_20261120.md)). Anyone can now tap **We ran out**
next to Record waste. It doesn't change stock; a manager sees the report on
the stock list and either confirms that none is left (setting it to zero) or
dismisses it ([record](R1C_RUN_OUT_REPORTS_LOCAL_EVIDENCE_20261120.md)). Each supplier can now
have a delivery schedule: how often you order and how many days delivery takes
([record](R1D_DELIVERY_RHYTHM_LOCAL_EVIDENCE_20261120.md)). Pantrack now suggests how much of
each product to keep, explains why in plain words, and lets an owner or
manager tap **Use this level**
([record](R1E_SUGGESTED_LEVELS_LOCAL_EVIDENCE_20261121.md)). You can now choose how careful the
suggestions are (Lean, Balanced or Cautious) for the whole café or for one
product, and **Ignore** a suggestion until its numbers change
([record](R1E2_CAUTION_IGNORE_LOCAL_EVIDENCE_20261121.md)).

**Order page by supplier (2026-11-19):** the New order page now shows one
list per supplier that you can open and close, so it stays tidy as you add
products. Each supplier's heading shows how many products you've added, their
cost, and how close you are to that supplier's minimum order. With many
products, the lists start closed, and Pantrack remembers which ones you
opened. Searching opens the suppliers that match. The category buttons now
match your own products, and "In my order" shows just what you've chosen
([record](ORDER_SUPPLIER_GROUPS_LOCAL_EVIDENCE_20261119.md)).

**Sign-in screens (2026-11-18):** signing in now happens on the first page
you see, with a short description of Pantrack beside it. You can switch
between "Sign in" and "Create account", show your password while typing, and
watch the password rules tick off. Mistakes show in a red box, and after
signing up or asking for a new password you see a clear "Check your email"
page. The confirm, sign-out and invitation pages match
([record](SIGNIN_SCREENS_LOCAL_EVIDENCE_20261118.md)).

**Waste from a photo (planned, 2026-11-16):** you'll be able to take a photo
of waste (say, five end-of-day croissants), write a short note, or both, and Pantrack will
fill in the waste form for you to check before saving. Nothing is saved
without your confirmation. Photos aren't kept. It's capped at $10 a month, and
it's off until you turn it on ([decision](decisions/0010-photo-waste-suggestions.md),
[plan](WASTE_AND_MARGIN_ROADMAP.md#w4--photo-waste-suggestions)). The server
side is built and tested with a pretend reader
([record](W4B_PHOTO_WASTE_SUGGESTIONS_LOCAL_EVIDENCE_20261116.md)), and so is the
Waste page screen ([record](W4C_PHOTO_WASTE_SCREENS_LOCAL_EVIDENCE_20261116.md)).
The on/off switch (yours alone, off until you turn it on) and the $10 monthly
cap are built too ([record](W4D_PHOTO_WASTE_SWITCH_AND_CAP_LOCAL_EVIDENCE_20261116.md)).
The connection to your OpenAI account is built and tested without spending
anything ([record](W4E_PHOTO_WASTE_OPENAI_READER_LOCAL_EVIDENCE_20261116.md)).
Next, you add a key ([how](PHOTO_WASTE_OPENAI_SETUP.md)) and approve a small
paid test with sample photos.

**Easier units (2026-11-16):** setting up stock now reads like a sentence:
"Oat milk comes in a carton that holds 64 fl oz". Pantrack guesses the
container and unit from the name. The café picks US or metric units once.
Recipes show how an amount relates to what you buy, such as "about 6 per
carton". Counting asks for full cartons plus how full the open one is (¼, ½,
¾). Syrups and spreads can be measured in pumps or scoops
([record](EASIER_UNITS_LOCAL_EVIDENCE_20261116.md)).

**Recipe options (2026-11-14):** the owner chose how drink choices work: each
item keeps only its fixed ingredients, and milk, syrups and ice are shared
"option sets" set up once ([decision 0009](decisions/0009-recipe-option-sets.md)).
The first step lets an item have up to 64 options (the café has more than 16)
and allows options that change no stock, like "extra hot"
([record](RECIPE_OPTION_LIMITS_LOCAL_EVIDENCE_20261114.md)). Pantrack can now
save option sets, attach them to items with per-item amounts, and update every
attached item when a set changes ([record](RECIPE_OPTION_SETS_LOCAL_EVIDENCE_20261114.md)).
The Recipes page now has screens for this: an Option sets view to create and
edit sets, and in each item a way to attach sets and change an amount for that
item only ([record](RECIPE_OPTION_SCREENS_LOCAL_EVIDENCE_20261115.md)). A set
you no longer need can be removed: it disappears from the list and from every
item using it, while past sales stay as they were
([record](RECIPE_OPTION_SET_REMOVAL_LOCAL_EVIDENCE_20261115.md)). Light or
no ice can now add a percentage more of whichever milk was picked, for example
25% more for light ice, so one ice set works for every size
([record](RECIPE_CHOICE_EXTRAS_LOCAL_EVIDENCE_20261116.md)). Each choice can now
be linked to its Clover option once, and every item using that set recognizes
it in Clover sales ([record](RECIPE_OPTION_CLOVER_LINKS_LOCAL_EVIDENCE_20261116.md)).
This completes the recipe options plan; it still needs trying with a real
Clover sandbox.

**Simpler screens (2026-11-14):** after trying a preview, the owner approved a
cleaner layout: one header with a company menu, page sections chosen only from
the side menu, "Create a new order" as the order page title, "supplier"
everywhere instead of "vendor", plainer messages, and "Coming soon" labels on
unfinished parts. The [record](UI_SHELL_NAVIGATION_LOCAL_EVIDENCE_20261114.md)
covers what changed and how it was checked. Setup & register now shows café
steps first, a "Set up products" walkthrough goes through products one at a
time, and stock shows in cases or bags first
([record](UI_SETUP_GUIDED_STOCK_LOCAL_EVIDENCE_20261114.md)). Sales now has its
own section in the side menu for recording sales and seeing past sales, with
future sales insights marked "Coming soon"
([record](UI_SALES_SECTION_LOCAL_EVIDENCE_20261114.md)).

**First real supplier:** Amazon Business, through Amazon's official connection for
business software ([decision 0007](decisions/0007-amazon-business-first-supplier.md)).
Baldor's and Amazon's website rules both forbid automated use, so the AI won't
work on either website. Amazon's official connection can search products, fill a
cart and test an order without placing it. The owner has created the Amazon
Business account and registered as a developer using the
[checklist](C3_AMAZON_BUSINESS_PREPARATION.md). Amazon's identity check needs a
registered business, so it waits until the owner registers one. The
[pretend-Amazon cart](C4_AMAZON_BUSINESS_FAKE_CART_LOCAL_EVIDENCE.md) now works
on this computer: it fills and checks a cart and cannot place an order. Amazon's
free practice version comes next. Baldor is set aside for later. The AI browser
will only be used on suppliers that agree in writing
([decision 0008](decisions/0008-ai-browser-only-with-supplier-permission.md));
the owner sends them a [permission request](C3_SUPPLIER_PERMISSION_REQUEST.md).
Nothing has been ordered and no supplier has been contacted.

The [seven document PRs](C4_PR_STACK_INTEGRATION_20261108.md) are merged into main.
They cover save-history review, exact-request continuation and explicit checks
of issued and unfinished files. All refreshed Windows/Linux CI jobs and the
complete combined local pipeline passed. No merge conflicts were found, and the
other contributor's G10 work is preserved. The next gate needs preparation on
the merged source; these merges did not deploy the app, run the gate or change
the hosted database.

[G10](C4_FULL_OFFLINE_GATE_RUN_20261105.md) stopped at the same browser step as
G9, with every safety audit passing. Testing outside the real project folder
found the cause: a browser tab occasionally freezes, while a new tab still works.
The worker now switches once to a fresh tab for pages that only show information.
After adding an item, it switches only when the store has confirmed that addition,
and it never adds the item again.

[G11](C4_PACK_LABEL_EVIDENCE_20261109.md) passed every step and safety audit. The
paid test with the real AI model then stopped safely at its first practice case.
After adding two items correctly, the AI's own checker called the cups label
"sleeve of 50" incomplete because it has no size like "× 1 lb", so the worker held
the job for review. It cost about one cent. The AI now gets one shared rule:
a pack label copied exactly as shown is complete, whatever its form.

[G12](C4_VERIFIER_REHEARSAL_20261109.md) also passed everything. Its paid test
stopped at the first case again: the AI's checker looked for a field literally
called "pack label" and missed `unitLabel`. The instructions now name every field
exactly. To stop finding these one hour-long cycle at a time, a new practice round
sends only the AI's checking step the saved readings for every practice case, for
a few cents and with a separate go-ahead. That practice round passed.

[G13](C4_DUPLICATE_INDEX_20261110.md) passed everything. Its paid test passed five
practice cases, then stopped safely at the sixth. There, two products share the
same code, and the AI's checker said it still needed to check their position
numbers, so the worker held the job. It cost about four cents. The AI now gets one
shared rule for counting product positions. Each AI reading is now kept privately,
so a future failure shows its cause, and the practice round now covers every
problem case in both page layouts. The budget counter reserves a cautious maximum
for every AI request and showed $3.41 used, while real use is about $0.22. After
the owner compares OpenAI's billing page, a recorded settlement will set it to the real
amount, keeping the $5 limit. That settlement is done: $0.22 used, $4.78 free.

The practice round that followed read every real page correctly, including the one
that failed. But in 2 of 24 checks of saved readings, the checker wrongly said "not
complete". One was a wording slip in the new rule, now fixed. The other looked like
chance. A paid test needs about 36 checks to all come back complete, so the next
practice round checks each page four times, to measure how often this happens,
before G14.

That practice round came back 48 of 48 complete, and G14 passed everything. The
paid test then passed 11 of 12 cases for about nine cents. In the last one, the AI
read both identical coffee listings correctly. But the checker said "not complete"
because an oat-milk product appeared after them, so the job was safely held for
review. The checker is now told that other products before, between or after the
requested ones never make a reading incomplete. The next steps are another
practice round, a budget settlement, G15, and a fresh go-ahead for the paid test.

After a second budget settlement, the practice round came back 48 of 48 complete
again, and G15 passed everything. But the paid test stopped at its very first
request, because OpenAI refused the AI key: it had expired. Nothing was read or
added. After the key is replaced, a short practice round will confirm it works,
then G16 and a fresh go-ahead for the paid test.

With a new key, the practice round passed 48 of 48 again, and G16 passed
everything. The paid test passed its first case, then stopped safely on the
second: the AI read the cart's existing item code and its pack size as one name,
and the program caught the mismatch before adding anything. The AI is now told to
keep the item code and the pack size apart, and the practice round now also
re-reads every starting cart. The next steps are that practice round, a budget
settlement, G17, and a fresh go-ahead for the paid test.

After a budget settlement, the practice round read every cart correctly, and G17
passed everything. **The paid test then passed all 12 cases** for about $0.09:
the four normal and trick carts were prepared exactly, and the eight problem carts
were held for a person to review. Nothing was sent anywhere outside the test store,
and no checkout or order happened. This proves the AI cart preparation on the
fictional local store only. The OpenAI bill for the practice round and the paid
test together was $0.16, a little under the program's own count of $0.23, so the
program's budget stays on the safe side. Timing it against doing it by hand and
trying a real supplier are still to come.

Latest addition: [Check prepared file now](C4_PREPARED_FILE_CHECK_LOCAL_EVIDENCE.md)
checks the current file for an unfinished save and records what it found. It can
recover the same result after a lost reply or stop/retry. It does not issue,
generate, replace or approve a copy. A new local migration adds safe check-history
entries while preserving save rules; no hosted database was changed. Native,
signed-in desktop/phone and all six complete local project checks passed.
Final-head Windows/Linux CI remains an integration requirement. Formal replacement
copies still need the owner/manager role decision.

Latest addition: [Prepared file evidence](C4_PREPARED_FILE_EVIDENCE_LOCAL_EVIDENCE.md)
shows the original details and recorded checks for copies that never finished
being issued. It distinguishes no preparation record from a prepared file and
explains when a stored check matched or remained uncertain. Opening/refreshing it
does not inspect storage, issue a copy or change records. Signed-in desktop/phone
and all six complete local project checks passed. Final-head Windows/Linux CI
remains an integration requirement. This is separate from continuing a save or
checking a file now.

Latest local addition: [Continue original save](C4_DOCUMENT_SAVE_CONTINUATION_LOCAL_EVIDENCE.md)
can recover a document save from its server record after the browser loses it.
Only the person who started it can continue it, with current manager/owner access.
It keeps the same request and copy identity; changed sources or unsafe files stay
held. Its feature/browser tests and all six local project checks pass, including
the complete test run. Clean-machine checks are pending at publication.
No new database structure or online changes are added. G8 is the latest separate
testing plan; its protected merge window still applies.
The historical verification table below retains its October 14 results. Detailed evidence is
in [current status](CURRENT_STATUS.md) and the [full roadmap](PANTRACK_MILESTONES.md).

## Where we are

**Pantrack has its development foundations. We are finishing restocking
suggestions and the supplier-cart workflow before a real café trial.**

Accounts, inventory, recipe history and the sales-processing foundation are
accepted for development. Clover passed its approved, limited sandbox tests.
Restocking calculations and proposal history are built locally. Purchase-order
and practice-cart components are also built locally.

The [October 24 online-update rehearsal](C2_DEV_RELEASE_PREPARATION_20261024.md)
passed for its old candidate and eleven updates, `0024`–`0034`. The source now
has 45 database migrations through `0044`, so that rehearsal does not cover the
latest changes. The owner confirmed test data and no connected automatic-build
repository, then deferred the online update. The files and backup are retained;
before resuming, refresh the online state, backup, rehearsal and release files.
No new online inspection, maintenance, database update or deployment ran here.

The [local draft PDF](C4_DRAFT_PDF_LOCAL_EVIDENCE.md) is now built and tested.
The practice screen can download a readable supplier list with exact quantities,
estimated prices and review warnings. Missing prices stay clearly unavailable.
This first slice used fictional examples; subsequent slices below completed
saved-draft PDF/Excel downloads in the signed-in local app.

The [Excel download](C4_DRAFT_XLSX_LOCAL_EVIDENCE.md) is now built and tested too.
It includes a summary and a sortable/filterable item list, preserves exact values
as text, and keeps missing prices clearly unavailable. Editing the spreadsheet
does not change Pantrack.

The [saved-draft export checks](C4_SAVED_DRAFT_EXPORT_LOCAL_EVIDENCE.md) now pass
locally. Only a manager or owner from the correct company can read the export,
and it must match the current saved revision. Changed or canceled drafts are
blocked; manual items, quantities and missing prices keep their saved values.
The [saved-draft PDF/Excel adapter](C4_SAVED_DRAFT_DOCUMENTS_LOCAL_EVIDENCE.md)
now uses those saved values with the existing document engines. Browser downloads
and independent file readers passed, including manual items, missing prices and
long quantities. The [manager download buttons](C4_SAVED_DRAFT_DOWNLOADS_LOCAL_EVIDENCE.md)
are now connected and tested locally. They use the current saved revision,
stop if access or the draft changes, and let the manager cancel, retry or reload.
PDF/Excel downloading from a saved draft is complete on this computer.
The [saved-order search and filters](C4_PO_HISTORY_FILTERS_LOCAL_EVIDENCE.md)
are now built and tested locally too. Managers can search PO numbers/suppliers,
filter draft/reviewed/canceled status, and page through matching results.
The [complete history downloads](C4_FILTERED_HISTORY_EXPORTS_LOCAL_EVIDENCE.md)
now export every matching page to PDF or Excel, up to 100 drafts and 1,000 lines.
They stop if access or matching records change, and refuse oversized results
without a partial file. Canceled drafts remain labeled as history. Actual app
downloads and independent file readers passed after combining the other
contributor's spending-limit work. This export feature needed no new database
structure. The [date filters](C4_HISTORY_DATE_FILTERS_LOCAL_EVIDENCE.md) now let
managers choose From/To days in New York time or UTC. The history and downloaded
files use the same dates, including daylight-saving changes. This passed the
full local checks and actual app downloads without a new database structure.
The [product/item filter](C4_HISTORY_PRODUCT_FILTERS_LOCAL_EVIDENCE.md) now finds
orders by saved descriptions, supplier SKUs or product IDs. It combines with
the other filters and keeps every line of each matching order in PDF and Excel.
Full local checks and actual downloads passed without a new database structure.
The [private, permanent document-copy contract](C4_DOCUMENT_ARCHIVE_CONTRACT_LOCAL_EVIDENCE.md)
is now built and tested locally. It keeps an exact saved copy, checks who can read
it, detects damaged files and handles an interrupted save without creating a
duplicate. Tests include recovery in a new process. Subsequent slices below
completed the local app connection. The [database record-keeping adapter](C4_DOCUMENT_ARCHIVE_D1_LOCAL_EVIDENCE.md)
now has its real application migration after the other contributor's receiving
work merged. It safely records saved-copy identity, permissions, retries and
history, and its migration/lifecycle checks pass locally. The
[private file-storage adapter](C4_DOCUMENT_ARCHIVE_R2_LOCAL_EVIDENCE.md) is now
built and tested locally too. It saves a copy once, checks its exact contents,
and can recover an interrupted save without creating another copy. Damaged or
missing files are held for review. This step adds no database structure and
does not change the online app or its database. The
[permanent-copy controls](C4_DOCUMENT_ARCHIVE_APP_LOCAL_EVIDENCE.md) are now
connected and tested in the local app too. Managers can save PDF/Excel copies
from an order or matching history and download the original file later, even
after the order changes or is canceled. Interrupted saves can be checked again
without creating a duplicate while the tab remains open, including after a
reload. Closing the tab loses the pending-save recovery record; issued copies
stay available in the server list. The
[read-only review screen](C4_DOCUMENT_ARCHIVE_REVIEW_LOCAL_EVIDENCE.md) is now
built and tested locally. It shows saves needing attention, their safe recorded
reasons and older checks. Refresh reads that history without retrying a save or
checking/changing a file. It handles waiting/unconfirmed saves and recorded
missing/damaged files, and refuses access outside the current owner/manager's
company. The [recovery policy](C4_DOCUMENT_RECOVERY_POLICY_20261101.md) now
separates retrying the same save, checking an existing file and making a linked
replacement. Originals and old failures stay recorded. Owner-only authorization
for formal replacements is proposed; whether managers may also authorize them
is still a pending choice. The [**Check file now** button](C4_ISSUED_FILE_CHECK_LOCAL_EVIDENCE.md)
is now implemented for saved copies. It checks the original file and records a
result without creating or replacing it. If the reply is interrupted, retry
retrieves that same check. Its local file-check and signed-in screen tests pass.
Broader testing hit two existing worker-test failures, including a Windows file
permission error; separate reruns passed. Clean-machine checks are still needed
before merging. The evidence report keeps that caveat visible.
That document step is now implemented in the continuation slice linked above.
The policy itself changed no app behavior.
The online release remains paused, and C4/M8 still have other open work.

The new commits add an optional AI reader for practice supplier carts and private
records of its completion checks. On October 25 the complete offline gate, including
the AI safety run, [passed all 21 checks](C4_FULL_OFFLINE_GATE_RUN_20261025.md) with
fake suppliers and mocked AI. The older second-item timeout's cause is still not
explained, and real AI, supplier and café tests remain. Since later changes
altered the source, [G7 subsequently passed every step and audit](C4_FULL_OFFLINE_GATE_RUN_20261031.md).
The paid attempt stopped before any provider request. The merged G8 plan fixes
that build boundary and requires fresh protected testing and authorization. Check its
operator's status before merging: no merges are allowed from preparation until
the paid run finishes. This update starts neither run. C4/M8 remain open.

At the last inspection, the online development app was behind GitHub. The six
bug fixes are merged, and the CI portability repair passed Windows/Linux checks
on its reviewed branch.
Online release/testing are still needed. No real supplier order or café pilot is
complete.

The [October 22 checks](C2_LOCAL_READINESS_20261022.md) verified October 20
source plus the local startup fix and passed the complete
local pipeline, including sign-in and company isolation. The test runner
executed 98 suites successfully and explicitly skipped ten POSIX-specific suites
on Windows. Existing stock/history and saved configuration were preserved.
Those are dated results; the newer local features above have their own linked
evidence and do not imply an online release.

**A checked box means complete within its stated scope.** Local means tested on
a computer with fictional data. Sandbox means tested with a provider's test
account. Neither means approved for real customers or production.

## Milestone checklist

| Milestone | What it means | Current status |
| --- | --- | --- |
| M0 | Run the project on a computer. | Baseline complete; desktop startup and the full local pipeline passed again on October 22. |
| M1 | Automatically check changes for errors. | Complete; the new missing-tool CI failure is repaired and covered by Windows/Linux branch checks. |
| M2 | Accounts, company access and permissions. | Accepted for development; hosted signup/recovery and independent security review remain follow-ups. |
| M3 | Reliable inventory, units and recipe history. | Accepted for development; newest fixes still need online validation. |
| M4 | Safely turn sales into ingredient deductions. | Accepted locally; newest recovery fixes still need online validation. |
| M5 | Connect and test Clover. | Accepted for the tested development sandbox scope; excluded cases and real café use remain unverified. |
| M6 | Connect a second register provider, Toast. | On hold awaiting Toast approval/testing access. |
| M7 | Explain what needs restocking and let managers review it. | Built locally; A8 online acceptance remains open. |
| M8 | Prepare exact supplier carts, let a manager check out, and record deliveries. | Partly built locally; the full offline gate (with mocked AI) passed on October 25. Supplier/full workflow acceptance remain open. |
| M9 | Reliable schedules, reminders and background work. | Weekly draft logic and settings screens are built/tested locally. Automatic Cron checks, hosted operations and alerts remain open. |
| M10 | Spending limits and financial safeguards. | Owner limit controls and password-confirmed over-cap approval are built/tested locally. Payment responsibility is decided; full acceptance remains open. |
| M11 | Prove the workflow in a real café. | Not started; requires two supervised count-to-delivery cycles. |
| M12 | Make it ready for multiple real businesses. | Not started; requires the café pilot first. |
| M13 | Add optional direct supplier APIs. | Deferred until production users exist. |
| M14 | Consider automatic purchasing or AI checkout. | Separate later project; disabled. |

The first launch is planned around **manager-controlled checkout**. AI prepares
a cart; it does not place an order. M13/M14 do not block that launch. The Toast
gate has not been waived.

## Person A — inventory and restocking

A1–A7 are complete for local development. **A8 is the next open A step.**

- [x] **A1:** Agree how units, old records, counts and recipe history work.
- [x] **A2:** Define how sales safely subtract ingredients.
- [x] **A3:** Add the required inventory/history database structures.
- [x] **A4:** Build exact inventory, recipes, counts and manager screens.
- [x] **A5:** Accept M3 for development and hand the inventory contract to B.
- [x] **A6:** Build the restocking calculation engine; suggestions only.
- [x] **A7:** Save proposal history, handle edits/changed stock, prevent duplicate quantities and hand the contract to C.
- [ ] **A8:** Finish M7 acceptance with online manager/browser, end-to-end and simultaneous-request tests.
- [ ] **A9:** Measure inventory and suggestion accuracy during the approved café pilot.
- [ ] **A10:** Verify inventory onboarding, export/deletion and backup recovery before release.

Evidence: [A5 acceptance](M3_A5_ACCEPTANCE.md), [A6 calculations](M7_A6_LOCAL_EVIDENCE.md),
[A7 lifecycle](M7_A7_LIFECYCLE_EVIDENCE.md) and [A8 local flow/remaining gates](M7_A8_SERVED_LOCAL_EVIDENCE.md).
B7 is accepted within its recorded scope; waiting for B7 is no longer A8's blocker.

## Person B — sales and register connections

B1–B7 are complete within their local or accepted sandbox scope.
**B8 is on hold for Toast access.**

- [x] **B1:** Agree on sales events, duplicates, refunds and held sales.
- [x] **B2:** Test sales processing against a fake inventory service.
- [x] **B3:** Store sales events and their review/audit history.
- [x] **B4:** Connect sales to exact inventory and manager recovery tools.
- [x] **B5:** Accept M4 for local development.
- [x] **B6:** Build Clover locally and test with fake provider responses.
- [x] **B7:** Accept the tested Clover development sandbox cases.
- [ ] **B8:** Obtain approved Toast access, build its native connection and pass its sandbox tests.
- [ ] **B9:** Measure missed, delayed, duplicate and held sales during the approved café pilot.
- [ ] **B10:** Finish register onboarding, abuse protection and company-isolation release checks.

Evidence: [B5 acceptance](M4_B5_LOCAL_EVIDENCE.md), [B6 local adapter](M5_B6_LOCAL_EVIDENCE.md),
[B7 bounded acceptance](M5_B7_ACCEPTANCE_REVIEW.md) and [Toast handoff](M6_TOAST_ACCESS.md).
B7 does not prove native webhook retry or every Clover order state. Polling
recovery is the accepted fallback; real café and production approval are separate.

## Person C — platform, suppliers and operations

C1–C2 are complete for development. **C3 decisions and C4 components remain
open**, although substantial C4 code has been merged.

- [x] **C1:** Accept development accounts and company permissions.
- [x] **C2:** Record the development evidence and deployment limits.
- [ ] **C3:** Finish supplier permission, account/location/product, budget, payment and operations decisions.
- [ ] **C4:** Finish the safe purchasing platform and controlled browser/model tests.
- [ ] **C5:** Accept the complete supplier/cart/manager-checkout/confirmation/delivery workflow after M7.
- [ ] **C6:** Provision and test schedules, reminders, worker recovery and alerts.
- [ ] **C7:** Finish spending controls and financial acceptance.
- [ ] **C8:** Coordinate the two approved café pilot cycles and collect A/B/C evidence.
- [ ] **C9:** Finish security, support, privacy, recovery and production release evidence.

C4 already has local purchase-order drafts/revisions, supplier profiles,
preparation permission and spending reservations, saved jobs, worker access,
private practice-browser sessions, progress screens and uncertain-cart recovery.
The document downloads, filters and permanent saved copies above are complete
locally. Later merged work also includes:

- [Supplier confirmation](C4_SUPPLIER_CONFIRMATION_LOCAL_EVIDENCE.md) and
  [owner approval above the cap](C4_OVER_CAP_APPROVAL_LOCAL_EVIDENCE.md).
- [Blind delivery counts and manager approval](C4_DELIVERY_RECEIVING_LOCAL_EVIDENCE.md),
  followed by [order closure](C4_ORDER_CLOSURE_LOCAL_EVIDENCE.md).
- [Suggestions per supplier](C4_SUPPLIER_SUGGESTIONS_LOCAL_EVIDENCE.md),
  [weekly draft logic](C4_WEEKLY_SCHEDULES_LOCAL_EVIDENCE.md) and
  [schedule settings/results screens](C4_WEEKLY_SCHEDULE_SCREENS_LOCAL_EVIDENCE.md).
  Automatic Cron execution is not connected.

[G5 passed the complete 21-step offline gate](C4_FULL_OFFLINE_GATE_RUN_20261025.md),
including 30/30 reliability cases and 50 AI safety cases. All AI was mocked and
suppliers were fictional; this does not explain the older timeout or prove real
model/supplier acceptance. The merged G6 plan requires new evidence on current
source before a separately authorized paid test, with no intervening merges.

Still open: the explicit file-check feature, server-assisted continuation and
the formal replacement-role choice/implementation; the current-source G6/real-model
sequence; hosted privacy/safety and document acceptance; permitted supplier
access and production mappings; and complete supplier/checkout/confirmation/
delivery acceptance. Reuse the local features rather than rebuild them.

Evidence: [C2 closeout](C2_M2_CLOSEOUT.md), [Baldor preparation](C3_BALDOR_PREPARATION.md),
[Amazon Business preparation](C3_AMAZON_BUSINESS_PREPARATION.md),
[latest local cart reconciliation](C4_PO_CART_RECONCILIATION_LOCAL_EVIDENCE.md),
[earlier AI evaluation and its recorded limits](C4_PO_CART_AI_LOCAL_EVIDENCE.md)
and [PO/cart integration checklist](PO_AI_CART_INTEGRATION_ROADMAP.md).

## Historical verification — October 14

| Check | Result on 2026-10-14 |
| --- | --- |
| Code reviewed | New feature commits `de970c8` and `12de73b`, above merged PR #8/#9; the checklist/CI follow-up is PR #10. |
| Automated checks | Incoming `12de73b` failed both OS jobs because a tool was missing. The focused repair passed Windows/Linux CI on its reviewed branch; PR preview was skipped by configuration. |
| This computer | 87 test suites, typecheck, build and all 35 local database migrations passed. The app-startup check failed and needs investigation. |
| Six tracked bugs | All six are locally closed; their source is on main. This is not a full security review. |
| New AI cart tests | Optional reader and completion-evidence code are built. Full real-model acceptance and the latest offline reliability gate remain unfinished. |
| Online app | Cloudflare still runs `65373b3`, deployed October 5. It does not yet have the PR #8/#9 changes. |
| Online database | 24 migrations applied, through `0023`; 11 newer migrations, `0024`–`0034`, are pending. |
| Cloudflare automatic builds | Could not verify the Git/build settings: its read APIs denied access (`403`). |

A migration is an ordered database update. Pushing commits to GitHub does not
prove that the online code or database received them. The October 14 database
check only read migration history and wrote no data; it did not validate every
saved business record. No signed-in hosted/browser walkthrough was performed in
that check. Later local startup and G5 passes supersede the failure/pending
results above. Hosted reads were last refreshed October 24; the old 11-update
range does not describe the complete current source through `0044`.

The repair's [Windows/Linux CI](https://github.com/magkaniotisleonidas28-star/Pantrack/actions/runs/38508252498)
passed for `456ad67`; [PR #10](https://github.com/magkaniotisleonidas28-star/Pantrack/pull/10)
tracks the final synchronized checklist. Incoming main's Supabase Preview passed,
while PR preview creation was skipped because it is disabled. Neither proves
the full login/recovery workflow. See the [sync verification record](C2_STATUS_SYNC_20261013.md).

## What happens next, in order

The local startup error is repaired within the recorded October 22 scope.
Release preparation passed on October 24, but the owner deferred the online
update. Independent local supplier/cart work can continue while it waits.
The October 25 mocked gate passed; the new G6 plan requires current-source
evidence for a real-model test, whose status must be coordinated with its operator.

1. **Keep the deferred online release on hold.** Its old eleven-update rehearsal
   is retained. Refresh the online state, complete current migration range,
   backup/recovery rehearsal and candidate when the owner requests resumption.
2. **Authorize and perform that specific development release, then test it online.**
   Record the inventory, sales recovery/readiness and count/planning results with
   fictional data. The old stock history must stay intact.
3. **Finish A8/M7.** Record the online proposal screens, complete sales-to-proposal
   flow and simultaneous-request/source-change tests.
4. **Finish C4/C5 and M8 without duplicating local features.** Coordinate the G6
   preparation/gate and separately authorized real-model run. Merge no work
   between preparation and the paid run's finish. After that restriction clears,
   integrate the local document review and policy in order. The next isolated
   document build is the explicit issued-file check; formal replacements wait
   for their role choice and implementation.
   Finish supplier access/budgets and hosted/full-workflow
   acceptance using the existing document, confirmation and receiving features.
   Supplier cart tests and real manager checkout need separate authorization.
5. **Finish operations and spending controls, then the café pilot.** Complete
   M9/M10 and resolve M6/Toast before M11; run two supervised delivery cycles.
6. **Finish M12 production readiness.** Complete security, backup/restore,
   monitoring, support and onboarding checks after the pilot.

Supplier decisions and isolated local C4 development can continue alongside
release preparation and A8; coordinate integration around the G6 merge restriction.
Toast can resume when its approved access arrives.
Supplier submission and automatic purchasing remain disabled.
