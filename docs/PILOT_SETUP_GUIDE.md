# Pilot setup guide

A step-by-step checklist for setting up the pilot café on Pantrack, written for
Pantrack's owner. It is step P6 of the
[Clover pilot connection roadmap](CLOVER_PILOT_CONNECTION_ROADMAP.md) and uses
the [café account](CAFE_ACCOUNT_ROADMAP.md) built in steps S1 to S6.

Written: 2026-12-07. **Try it once on the test café first**, on the development
site, once the latest café account steps are released there (ask Claude). Parts
B and C work there as written. Parts D and E need the Clover sandbox test
account instead, because the café's own token (decision 0014) works only on the
pilot site, and sales come in there only while sync is on (ask Claude).

Some steps are mine (Claude's) and need your go-ahead each time. They are
marked **(ask Claude)**. Secrets, such as passwords and tokens, are always
typed by you, straight into the right website, and never into the chat.

## What works today, and what doesn't yet

- **Works:** the café account with PINs, the café tablet, staff names,
  products, stock and opening counts, recipes, waste, run-out reports, staff
  counts with "Are you sure?", and linking the café's Clover menu to recipes.
- **Works, read only:** connecting the café's own Clover token and checking 5
  recent paid orders against the Clover dashboard. Nothing is imported.
- **Not yet:** sales coming in from Clover at the pilot café. Pantrack can't
  import sales with the café's own token. That needs a later step: either the
  approved live Clover app, or a change that lets this one café's token import
  sales from a starting point after the opening counts. Both need your
  go-ahead (step P7).

## Part A — Before the café (you, once)

1. **Bring the pilot site up to date (ask Claude).** On 2026-12-11,
   `pilot.pantrack.app` ran `dbfe93e`: the café account steps, the café's own
   Clover token and every database update. Before any later release, I check
   it read-only first, back it up, and then release, each step with your
   go-ahead.
2. **Set the Owner PIN reset email.** In Supabase, for the project the pilot
   site signs in with, set the **Magic Link** email template exactly as in
   [the sign-in setup](M2_SETUP.md). Without it, a forgotten Owner PIN can't
   be reset.
3. **Ask the café for a read-only Clover token.** In its Clover dashboard, the
   café makes an API token with **read** access to Merchant, Orders, Inventory
   and Payments only, and nothing else. The café can delete it at any time.
4. **Enter the pilot's Clover secrets.** In Cloudflare, on the Worker
   `pantrack-pilot`, add four secrets yourself. All four are needed; until
   then, **Connect with café's Clover token** doesn't appear.
   - `VENDOR_ENCRYPTION_KEY`: a random key that locks Pantrack's saved
     connection details. Make it with `openssl rand -base64 32` in Terminal,
     or use the command below. Set it once and leave it; if it ever changes,
     choose **Disconnect** and connect again.
   - `CLOVER_PILOT_MERCHANT_TOKEN`: the café's token;
   - `CLOVER_PILOT_MERCHANT_ID`: the café's Clover merchant ID;
   - `CLOVER_PILOT_COMPANY_ID`: the café's ID in Pantrack, from step 6 below.
     Pantrack doesn't show it on screen: open **Setup & register** with the
     browser's developer tools on the **Network** tab, and copy the value after
     `companyId=` in the `api/clover` request.

   Or, from the Pantrack folder in Terminal, where each command asks for the
   value so it isn't saved anywhere else:

   ```sh
   openssl rand -base64 32 | npx wrangler secret put VENDOR_ENCRYPTION_KEY --name pantrack-pilot
   npx wrangler secret put CLOVER_PILOT_MERCHANT_TOKEN --name pantrack-pilot
   npx wrangler secret put CLOVER_PILOT_MERCHANT_ID --name pantrack-pilot
   npx wrangler secret put CLOVER_PILOT_COMPANY_ID --name pantrack-pilot
   ```

   Each secret takes effect on the pilot at once, with no release. You can do
   this after step 6. Tell me when they're in; I never see them.

## Part B — The café account (at the café, about 20 minutes)

5. **Make the café's one account.** On `pilot.pantrack.app`, sign up with the
   café's own email and a strong password. Managers will know this password;
   the PINs below are what keep the owner's pages safe.
6. **Create the café.** Enter its name and choose **Create company**. Pantrack
   goes straight to **Create the café PINs**; this can't be skipped.
   - **Manager PIN:** 4 to 8 digits, shared by the managers.
   - **Owner PIN:** 6 to 8 digits, different, kept to yourself.
   - Easy ones such as 1234 or a birthday are refused.
7. **Set up this device.** Choose **My own phone or laptop** for yours, give it
   a name, and choose **Set up this device**. It opens at Staff level: choose
   **Unlock** and enter the Owner PIN.
8. **Set up the café tablet.** On the tablet, sign in with the café's email and
   password and choose **Café tablet**. It stays at Staff level, so anyone at
   the counter can record waste, report run-outs and count stock. A manager
   taps **Unlock** and the Manager PIN for more; it locks again after 5 minutes
   unused (15 on your own device). **Lock** locks it at once.
9. **Staff names.** In **Staff names**, add the first names of the team. The
   tablet then asks "Who's this?" at the start of each task, with **Skip**.
   You can switch **Ask staff for their name** off. A name is a note, not proof
   of who it was.
10. **Check the devices.** **Devices & PINs** lists every signed-in device;
    disconnect any you don't recognise. Changing the café password signs out
    every device.

## Part C — Products, stock and recipes

11. **Products.** In **Product catalog**, add what the café buys, and choose
    **Remove sample products** (or **Remove** on each) for the examples it
    doesn't use. A product used by a current recipe can't be removed until the
    recipe stops using it.
12. **Set up and count each product.** In **Inventory → Stock**, for each
    product: **How it comes** (the unit it's counted in and the pack it's
    bought in, such as cartons in cases of 12), then how much is on the shelf
    now. That first count is the opening count; everything after builds on it.
    Do these just before sales start coming in.
13. **Recipes.** In **Inventory → Recipes**, add each drink and food item with
    its ingredients, then the shared options (milks, syrups, ice) and their
    sizes. Recipes don't apply to sales from before they existed.

## Part D — Clover (reads only)

14. **Connect the café's token.** In **Setup & register**, choose **Connect
    with café's Clover token** (only shown once step 4 is done and the pilot is
    released). Pantrack checks that the token reads the right Clover account
    and can read orders, items and payments, and changes nothing in Clover.
15. **Check 5 recent paid orders.** Choose **Check recent paid orders** and
    compare each with the Clover dashboard: time, total, items and options.
    The last column shows how Pantrack would read it: a sale, a pause with a
    reason (such as a custom amount), or skipped because not paid. Write down
    any that don't match by order ID only, never with customer details.
16. **Link the menu.** Choose **Load Clover menu**, then link each Clover item
    to its Pantrack recipe (**Map Clover items**), and each Clover option to a
    recipe option (**Map Clover modifiers**). Items that aren't made from
    stock, such as gift cards or "to go", are marked **Not tracked** in
    **Sales** when they first appear in a paused sale.

## Part E — The first day of sales (once imports are switched on)

17. **Before opening:** the opening counts are done (step 12) and the menu is
    linked (step 16). Then, in **Setup & register → Sales import**, choose
    **Start importing sales from now**. Earlier sales stay out. Pantrack checks
    Clover every 10 minutes; **Check for sales now** checks at once
    ([decision 0018](decisions/0018-clover-pilot-sales-import.md)).
18. **During the day:** every Clover sale either takes its ingredients off
    stock once, or is **paused** with a reason and takes nothing. Nothing is
    sent to suppliers.
19. **At closing,** in **Sales**: for each paused sale, link the item to a
    recipe or mark it **Not tracked**, then try the sale again. Check that no
    sale came in twice.

## Part F — Every day

20. **Home → To do** lists what needs you:
    - **Counts to check:** staff counts saved after "Are you sure?". Choose
      **Looks right** or **Undo**.
    - **Run-out reports** from the team: confirm none is left, or dismiss.
    - **Paused sales** waiting for review.
    - **Counts due:** products not counted in 7 days.
21. **Counting:** staff count on the tablet from **Stock → Count**, with no
    approval. A product's latest count can be undone in **Inventory →
    Activity**; stock goes back to before it, and both stay in the history.

## Part G — Pausing, disconnecting and switching back

- **Pause sales import:** turning sync off (the setting
  `PANTRACK_CLOVER_SYNC_ENABLED` set to `disabled`, released) stops new sales
  coming in; nothing already recorded changes (ask Claude).
- **Disconnect Clover:** **Disconnect** in **Setup & register** (owner only).
  Recipe links and Not tracked marks are kept for reconnecting. The café can
  also delete its token in Clover at any time; Pantrack then shows that Clover
  access was removed.
- **A lost or stolen device:** disconnect it in **Devices & PINs**, or change
  the café password to sign out every device.
- **A forgotten Owner PIN:** **Forgot the Owner PIN?** in **Devices & PINs**
  emails a link to the café's email (step 2), never using the password.
- **Back to separate accounts:** the setting `PANTRACK_CAFE_ACCOUNTS` set to
  `disabled` and released brings invitations back and makes PIN setup
  optional, with no data lost (ask Claude).

## When P6 is done

When you have walked through Parts B and C, and D and E with the sandbox
account, on the test café, tell me what was unclear or missing. I'll fix the
guide and record that P6 is done.
