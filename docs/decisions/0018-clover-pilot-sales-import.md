# Decision: sales import with the pilot café's own Clover token

- Status: accepted by the owner on 2026-12-12 ("make a plan to implement these
  steps and then execute"); implementation in this step
- Date: 2026-12-12
- Roadmap: [Clover pilot connection](../CLOVER_PILOT_CONNECTION_ROADMAP.md), step P7
- Amends: [decision 0014](0014-clover-pilot-merchant-token.md), point 5
  ("No sales import in this step"), for the pilot café only

## Context

Decision 0014 connected the pilot café with a read-only token it made in its
own Clover dashboard, and left sales import for a later task. Sales sync only
ran on Clover's sandbox. On 2026-12-12 the owner had linked Clover items to
recipes for a small test run and asked for sales import on the pilot.

A café-made token gets no Clover notices (they go to apps only), so Pantrack
has to ask Clover for new orders on a timer.

## Decisions

1. **Live import for the pilot café's token only.** Sales sync may run on
   Clover's live system only where the pilot token is set up
   (`CLOVER_PILOT_*` secrets) and `PANTRACK_CLOVER_SYNC_ENABLED` is `enabled`.
   Every live sync run also checks that the café is the pilot café, that its
   connection is the pilot token, and that the merchant matches; otherwise it
   reads nothing and records the refusal on that café. Clover sign-in (OAuth)
   connections on the live system still can't import. Sandbox is unchanged.
2. **The owner chooses the starting point.** Connecting sets none. In
   **Setup & register → Sales import**, the owner chooses **Start importing
   sales from now**. Sales before that moment are never read. Starting again
   keeps the first starting point. The start is audited
   (`clover.pilot_import_started`). Owners only.
3. **A 10-minute check.** The pilot gets the Worker's existing `*/10` Clover
   trigger. A version release doesn't change schedules, so the trigger is
   applied separately with `wrangler triggers deploy --env pilot`, with the
   owner's go-ahead. **Check for sales now** reads at once.
4. **Same handling as the sandbox.** Each order's own details decide whether
   it is a sale (paid), a refund or skipped. Unlinked items pause the sale for
   review in **Sales**; a sale is never counted twice. Nothing is sent to
   Clover or suppliers; requests are reads only.
5. **Switching off.** `PANTRACK_CLOVER_SYNC_ENABLED` set to `disabled` and
   released stops the check and **Check for sales now**; sales already recorded
   stay. Disconnecting Clover or deleting the token in Clover also stops it.

## Options considered

- **Start from the moment of connecting.** Rejected: the token was connected
  days before the menu was linked, so earlier sales would have been pulled in.
- **Start import automatically when the setting is released.** Rejected: the
  owner should choose the moment, after opening counts.

## Consequences

- No migration: the existing `clover_sync_state` table holds the starting point.
- The pilot release checks now require sales import on and exactly the
  10-minute Clover trigger (plus the stock summary on its separate trial).
- Local mocked-provider evidence only until the owner's first pilot run.
