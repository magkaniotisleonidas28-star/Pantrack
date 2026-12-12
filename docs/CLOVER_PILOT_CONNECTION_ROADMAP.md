# Clover pilot connection — roadmap

Owner request, 2026-11-22: connect Clover at the pilot café. The owner's
choices are in [decision 0012](decisions/0012-clover-pilot-connection.md):
- the pilot runs on `pilot.pantrack.app`;
- the Clover developer account is registered as an individual;
- items Pantrack doesn't track can be marked **Not tracked**;
- Pantrack checks Clover on its own every 10 minutes.

Each step is one reviewable outcome, with tests and an evidence record. Steps
P1 to P4 are local only. Nothing here contacts the café's Clover account,
changes a hosted site or turns on sales sync without the owner's go-ahead for
that exact action. Supplier submission and automatic purchasing stay off.

## Steps

Progress: P1 built locally on 2026-11-25
([evidence](CLOVER_P1_UNREADABLE_ORDERS_LOCAL_EVIDENCE_20261125.md)); no
migration was needed.
P2 built locally on 2026-11-25
([evidence](CLOVER_P2_NOT_TRACKED_LOCAL_EVIDENCE_20261125.md)) with migration
0055.
P3 built locally on 2026-11-25
([evidence](CLOVER_P3_SCHEDULED_SYNC_LOCAL_EVIDENCE_20261125.md)); no
migration.
P4 built locally on 2026-11-25
([evidence](CLOVER_P4_ACCESS_REMOVED_LOCAL_EVIDENCE_20261125.md)) with
migration 0056. That completes the local steps P1 to P4.
P5 sandbox session held on 2026-11-25/26 on the development site
([record](CLOVER_P5_SANDBOX_SESSION_20261126.md)). Its three code findings
were fixed locally in PRs #89 to #91. These were released on 2026-11-28 and
the busy-period test repeated: the budget fix worked, but paging through a
busy second stopped the sync
([evidence](CLOVER_SAME_SECOND_PAGING_EVIDENCE_20261128.md)). That was fixed
in PR #93, released the same day, and the repeated test passed. Next: P6.
P6a planned on 2026-12-06 in
[decision 0014](decisions/0014-clover-pilot-merchant-token.md): until the live
app is approved, the pilot café's own read-only Clover token checks the
merchant and 5 recent paid orders, with no sales imported.
P6a built locally on 2026-12-06
([evidence](CLOVER_P6A_PILOT_TOKEN_LOCAL_EVIDENCE_20261206.md)); no migration.
The pilot site's read-only check was recorded the same day
([evidence](CLOVER_P6A_PILOT_TOKEN_LOCAL_EVIDENCE_20261206.md#pilot-site-read-only-check--2026-12-06)):
it runs `main` at `ce68936` with all 59 migrations applied. It has no Clover
settings yet.
P6's [pilot setup guide](PILOT_SETUP_GUIDE.md) was written on 2026-12-07, with
the café account setup (PINs, tablet, staff names) added. P6 is done once the
owner has walked through it on the test café.

P7 sales import with the café's own token was decided and built locally on
2026-12-12 ([decision 0018](decisions/0018-clover-pilot-sales-import.md),
[evidence](CLOVER_PILOT_IMPORT_LOCAL_EVIDENCE_20261212.md)): the owner starts it
with **Start importing sales from now**, and the pilot checks Clover every 10
minutes. Not on the pilot until released with the owner's go-ahead.

| Step | Outcome | Schema? | Done when |
| --- | --- | --- | --- |
| P0 | Decision 0012 and this plan | No | Owner reviewed and merged |
| P1 | **One unusual order can't stop syncing.** An order Pantrack can't read safely is paused on its own with a plain reason, such as a custom amount, an item sold by weight, a very large order or refund details that don't add up. Syncing moves on to later orders | Checked during the step | Tests where an unreadable order sits between good ones: the good ones are applied once, the unusual one is paused with nothing taken from stock, and the checkpoint advances. A later fix or review applies it once |
| P2 | **Not tracked.** In Sales, owners and managers mark a Clover item or option **Not tracked**, or undo it. Those lines take nothing; the rest of the sale still comes off stock. New, unmarked items still pause the sale | Yes (not-tracked marks) | Mixed sales (tracked latte plus untracked gift card, plus a "to go" option) take exactly the latte's ingredients; unmarked items still pause; paused sales can be replayed once after marking; who and when are recorded; anonymous, wrong-company and role tests |
| P3 | **Automatic check every 10 minutes.** A scheduled trigger syncs each connected café where sales sync is on. The health panel shows the last automatic check | No (Worker trigger configuration) | Tests: overlapping triggers and a webhook at the same moment apply each sale once; a café that is disconnected or not set up is skipped; one café's error doesn't stop the others; catching up after more than 24 hours takes several runs, not several days |
| P4 | **Clover access removed.** Pantrack takes Clover's app notices; on uninstall, or when Clover refuses access, syncing stops and the owner sees **Clover access was removed — reconnect**. History and links are kept | Checked during the step | Tests for the uninstall notice (authenticated, right app, right merchant), refused refresh, reconnecting to the same merchant, and that a wrong merchant can't be used |
| P5 | **Real-café cases on the Clover test café.** On the development site's sandbox merchant, with the owner's go-ahead, try: a voided item, a voided payment, a one-line refund, an exchange, an item with sizes, two of the same item, a custom amount, an item sold by weight, a tip, a reopened order and a day with more than one page of orders. Record what Clover sends and what Pantrack did | No | An evidence record with each case's expected and actual stock use; anything that fails becomes its own fix before go-live |
| P6a | **Check the café's Clover with its own token.** The café makes a read-only Clover token; the owner enters it, with the café and merchant IDs, as pilot-site secrets. Pantrack's owner connects, Pantrack checks the merchant and read permissions, and **Check recent paid orders** shows 5 paid orders with lines, modifiers, payment status and how Pantrack would read each. Nothing is imported and no sales starting point is set ([decision 0014](decisions/0014-clover-pilot-merchant-token.md)) | No | Local: tests for the right café only, owner only, wrong merchant, missing permissions, Clover errors, a deleted or changed token, reads only, nothing written to sales or stock, OAuth unchanged and sync still off. Pilot, with the owner's go-ahead: the 5 orders match the café's Clover dashboard, recorded by order ID only |
| P6 | **Pilot setup checklist.** A plain step-by-step guide for the owner: Clover developer account, the live private app, Pantrack's pilot settings, connecting, linking, Not tracked, opening counts, the first-day check, daily checks, and how to pause or disconnect | No | Owner has walked through it once on the test café |
| P7 | **Go live at the pilot café.** Each outside step is done only with the owner's go-ahead: live app, pilot-site secrets, turning on sync, and connecting the café | Hosted only, with authorization | First two weeks: every Clover sale is either applied once or paused with a reason; no duplicates; paused sales reviewed. Feeds M11/B9 and the R1f stock-level trial |

Steps can overlap: P1 to P4 are independent, and P5 can run once they are
merged and released to the development site. The owner's Clover applications
(below) can start now.

## What the owner does in Clover

These are done by the owner, in Clover's developer dashboard for North
America. Nobody pastes personal details or secrets into chat or the
repository.

1. **Ask the café for written permission** for Pantrack to read its Clover
   sales during the pilot.
2. **Apply for a production developer account as an individual.** Clover
   asks for:
   - name, date of birth, home address and contact details;
   - an identity and sanctions check.

   Clover doesn't say how long approval takes.
3. **Create the live app** once the account is approved, set up like the
   sandbox app:
   - the site URL is the pilot site;
   - it only reads Inventory, Merchant, Orders and Payments;
   - its webhook is the pilot site's `/api/clover/webhook`, with **Orders** and
     **Apps** notices.
4. **Submit the app for approval as a private app.** Clover asks for:
   - a short description of what the app does;
   - a video, which can be recorded on the test café after P1 to P4;
   - the submission checklist (app settings, listing and releases).

   Clover discusses pricing during review.
5. **After approval,** send the café owner the app's install link. They sign
   in to Clover and approve it, starting from Pantrack's **Sales → Connect
   Clover**.

## What Pantrack's pilot site needs

These are done with the owner's go-ahead at the time.
- **Read-only check first.** Confirm which version and database migrations
  `pilot.pantrack.app` runs. Done on 2026-12-06
  ([record](CLOVER_P6A_PILOT_TOKEN_LOCAL_EVIDENCE_20261206.md#pilot-site-read-only-check--2026-12-06)).
- **Releasing.** The pilot's Worker settings are the `pilot` environment in
  [`wrangler.jsonc`](../wrangler.jsonc):
  - Worker `pantrack-pilot` on the `pilot.pantrack.app` custom domain;
  - database `pantrack-pilot-db`;
  - no schedule, no `workers.dev` or preview address.

  A release uses `pnpm deploy:pilot` ([script](../scripts/deploy-pilot.mjs)).
  - **Dry run (the default):**
    - it copies one commit of `main` with green CI and builds it for the pilot;
    - it checks the built config targets only the pilot;
    - it stops if the pilot database has migrations to apply, which is a
      separate, reviewed step;
    - it runs Wrangler's upload dry run.

    It changes nothing.
  - **`--deploy`**, with the owner's go-ahead:
    - it uploads a version tagged with the commit and sends it all pilot
      traffic;
    - it checks Cloudflare serves it;
    - it prints the command to roll back.

  It replaces the earlier manual release from a temporary folder and the old
  `Pantrack-pilot` checkout's config, which pointed to the old entry point.
- **Settings:**
  - `CLOVER_ENVIRONMENT=production`, set in the `pilot` environment;
  - the live app's ID, secret and webhook code, entered as secrets by the
    owner;
  - an encryption key generated directly into the site's secrets.
- **Turn on sales sync** (`PANTRACK_CLOVER_SYNC_ENABLED`) only after the
  webhook is verified and the café's recipes and opening counts are ready.
- **Pause at any time:**
  - turn sales sync off, which stops reading and keeps everything;
  - or use **Disconnect** in Pantrack, which removes the stored tokens;
  - the café can also remove the app in Clover.

## Not covered

- Clover outside North America, more than one location per café, and Clover
  menu changes made in Pantrack (Pantrack only reads).
- Putting stock back for refunds or voids after an item was made; the rule in
  decision 0003 is unchanged.
- Toast or other POS systems (M6).
