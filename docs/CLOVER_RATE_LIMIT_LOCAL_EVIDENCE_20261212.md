# Clover "slow down" replies — local evidence, 2026-12-12

## Problem the owner reported

On the pilot (pilot.pantrack.app), **Check recent paid orders** showed "Clover
is busy. Wait a moment and try again." That message is Pantrack's wording for
Clover's `429 Too Many Requests`.

## What Clover says (docs.clover.com, API usage and rate limits)

- Per token: **16 new requests a second** and **5 at once**.
- Concurrent-limit replies carry `retry-after` (seconds). A request made before
  that wait is over **makes the wait longer**, so pressing the button again can
  keep a café locked out.

Pantrack already runs one Clover job per café at a time (`withClover`), so it
does not overlap with itself. It did not read `retry-after`, did not space its
requests, and its message gave no wait time.

## Change (`src/lib/clover.ts`, `cloverJson`)

- A `429` with `retry-after` of at most 10 seconds is waited out and retried
  **once**; without `retry-after`, it waits 1 second and retries once.
- A longer wait is not retried inside the request; the message says
  "Clover asked Pantrack to wait N seconds. Try again after that."
- Requests from one Worker start at least 70 ms apart (under 16 a second).
- Other replies (401, 403, 5xx, redirects) are unchanged and not retried.
- No migration, no setting, no screen change other than the message.

## Checks (local only; fetch mocked, no Clover contact)

- New `tests/clover-rate-limit.mjs`: short wait retried once; no header waits
  1 s; still refused reports the seconds; long wait gets no early retry;
  unusable `retry-after` keeps the general message; 401/403/503/302 unchanged
  and not retried; back-to-back requests at least 70 ms apart.
- **Deliberate breakages, each caught, then restored:** no retry; no spacing;
  no wait time in the message; up to three retries; retrying long waits.
- All 16 Clover test suites passed, including the existing pilot-token check
  (a 429 without `retry-after` still ends in "Clover is busy").

| Check | Result |
| --- | --- |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (231 suites) |
| `pnpm db:check` | passed |
| `pnpm build` | passed |
| `pnpm addresses:check` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

## Not covered

- Whether something else used the café's token at the same time (another app
  or tool) is not known; Pantrack can't see other users of a token.
- The pilot keeps the old behaviour until this is released with the owner's
  go-ahead.

## Follow-up: early-waking timers (fixed with PR #149)

After #148 merged, GitHub's Windows check failed: `requests spaced: 60, 83, 57,
69, 80 ms`. Windows timers can wake about 15 ms early or late, and
`cloverTurn` trusted one pause and a fixed schedule. It now checks the clock
again after each pause (at most 5 pauses) and counts the next gap from when the
request really starts. `tests/clover-rate-limit.mjs` adds a timer that wakes
10 ms late, 25 ms early and on time in turn: the #148 code gave gaps of about
45 ms, a clock-recheck-only fix gave about 61 ms (as on Windows: 63 ms), and
the fix passed 5 runs in a row on this Mac.
