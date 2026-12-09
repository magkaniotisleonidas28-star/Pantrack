# Daily stock summary (R2c)

This Workstream C4 slice adds an Owner setting and a scheduled stock check for
local review. It uses the same reader and ordering as
[Home alerts](R2B_ALERTS_LIST_LOCAL_EVIDENCE_20261208.md). Manager and Owner
sessions can view the Home alert card. Staff sessions cannot read alerts.

## Café settings and receipts

In **Settings → Stock summary**, the owner can see the verified inbox, set the
shared café time zone, turn the email on or off, and find the last check and its
receipt reference. Until a zone is saved, the screen preselects this device's
time zone; the owner can pick another before saving. Saving needs only an
Owner-level session, the same as Spending limits, because managers know the café
password (decision 0013). The settings start off.
Opt-in requires one owner with a verified address and an IANA time zone.
Changing the owner or their verified address invalidates existing consent and
requires confirmation from the current owner.

The scheduler uses the café clock between 7:00 a.m. inclusive and 8:30 a.m.
exclusive. An opt-in before 7:00 a.m. can start that morning. A changed zone
takes effect on the next local date in the new zone. A checked date stays
closed and a missed morning is skipped. The first completed quiet check is
recorded as **No alerts**. An email contains up to five alerts, the count of
additional alerts and the number of stocked products without a forecast, when
applicable.

Migration `0065` adds versioned consent, audited through `security_audit`,
and daily receipts indexed by café and local date. A receipt tracks the
settings and time-zone versions, check and attempt timestamps, outcome and
provider message ID. Workers claim receipts atomically and require the same
claim to write results. A request already handed off can still arrive after an
opt-out. Pending receipts close on a later tick if consent or the zone changes
or the send window closes.

An existing local preview that applied `0064_stock_summary.sql` keeps its
settings and receipts when `0064_delivery_clearances.sql` and
`0065_stock_summary.sql` are applied.

| Last check | Meaning |
| --- | --- |
| Check in progress | The check is active or a retry is pending. |
| No alerts | The day's check finished with zero alerts. |
| Accepted by mail provider | Resend returned a message ID. Check provider events and the controlled inbox for delivery evidence. |
| Held for review | A handoff may have been accepted. Reconcile the recorded attempt times with provider evidence before retrying. |
| Failed | A known provider rejection, exhausted throttling or a check that could not finish. |
| Skipped | A check was superseded before a request was handed off. |

Use the receipt reference to find the matching D1 row and structured Worker log
entry. Logs carry outcome and reason codes. A message freezes before the first
request, retries at most three times on separate ticks with the same payload and
idempotency key, and is cleared when the receipt closes. A changed sending key
holds a pending message whose acceptance is unresolved. Avoid manually
resending a held receipt. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

## Local review and hosted trial

The Worker dispatches `*/15 * * * *` to stock summaries and `*/10 * * * *`
to Clover. Neither an opted-in café nor a configured cron is enough to send.
Sending also requires exact stock, `PANTRACK_STOCK_SUMMARY_SEND=enabled`,
an HTTPS `APP_ORIGIN`, a valid `STOCK_SUMMARY_FROM` and
`STOCK_SUMMARY_RESEND_API_KEY`. The pilot additionally requires an exact
`PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY` and
`PANTRACK_STOCK_SUMMARY_TRIAL_INBOX` match and the sender
`stock-alerts@auth.pantrack.app`. All runtime variables are documented in
[the example environment](../.env.example). The checked-in pilot cron list is
empty.

The fictional local walkthrough is covered by
[`tests/stock-summary.mjs`](../tests/stock-summary.mjs) and
[`pnpm access:check`](../scripts/cafe-access-check.mjs). The first dispatches
the Worker with a controlled clock and fake mail responses through a migrated
SQLite database. The second exercises Owner settings and follows a rendered
email link through sign-in in the built app. In a pinned Wrangler local
runtime, make a local copy of the built config alongside it and set
`no_bundle` to `false` so Wrangler adds the test middleware. Run
`wrangler dev --local --test-scheduled` with the copied config and a
throwaway D1 database. With sending disabled, a request to
`/__scheduled?cron=*%2F15+*+*+*+*` closes a seeded expired pending receipt
as **Held for review**.

A separately approved hosted trial starts with a fictional café and a
controlled inbox. Use a dedicated domain-scoped sending key. Build the reviewed
pilot configuration containing only the summary trigger and use the pilot
release validator in `--stock-summary-trial` mode. The usual pilot Worker,
domain, database, Clover-disabled, main-commit, CI and migration checks still
apply. Apply and verify the trigger after the Worker version deployment.
[Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) ·
[Resend key permissions](https://resend.com/docs/api-reference/api-keys/create-api-key)

The worker uses Pantrack's verified identity record, which refreshes when
Pantrack observes a provider-verified session. A change made directly in the
auth provider is invisible to background sends until Pantrack sees the new
verified address. Pause the affected café before changing the controlled
account outside Pantrack during a trial. Before real café enablement, validate
the account-change process, scheduled execution, Resend acceptance, inbox
receipt, authenticated Home navigation and opt-out on a subsequent due run.
Review Worker and D1 usage and the Resend quota shared with account mail. Each
café can send up to 31 summaries per month.
[Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) ·
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) ·
[Resend quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits) ·
[Resend email events](https://resend.com/docs/webhooks/event-types)

For rollback, pause sends, remove the hosted trigger if configured and restore
the previous Worker version. Keep the additive D1 tables and receipts for
investigation. Record hosted trial evidence separately before real café
enablement. Urgent email is a separate slice with its own consent, repeat and
quiet-hour rules.
