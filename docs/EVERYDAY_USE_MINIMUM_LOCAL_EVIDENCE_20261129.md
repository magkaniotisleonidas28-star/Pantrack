# Everyday use needs a week of records — local evidence

Recorded: 2026-11-29. Branch: `workstream-c/everyday-use-minimum`, based on
`main` at `24d78cb`. It is **local evidence only**: nothing was deployed. It
is the first small fix from the owner's product review of 2026-11-28, and
corrects [R1b](R1B_USAGE_ACCURACY_LOCAL_EVIDENCE_20261120.md).

## The finding

In a local café with made-up data and one latte sale, **Inventory → Usage &
accuracy** showed espresso beans at "21 lb (about 9½ boxes) a day", cups at
532 a day and milk at 3,596 fl oz a day.

When counts are too few, recorded use is divided by the time since the first
recorded use. Minutes after the first sale, that time is minutes, so one sale
was stretched into hundreds a day. The same could happen to "Really used … a
day" when two counts were taken close together.

## What changed

- **Recorded use** ([calculation](../src/lib/stock-usage.ts)) gives a daily
  figure only from `MIN_RECORDED_DAYS` = 7 days after the first recorded use.
  A week covers busy and quiet days.
- **Before that,** [the page](../src/components/workspace/stock-usage-panel.tsx)
  shows "—" and "Shown after 7 days of recorded use (0.1 so far)". "Nothing
  recorded yet" is kept for products with no use.
- **"Really used … a day"** is shown only when counts cover 7 days, the same
  rule everyday use already had for counts.

Suggested levels were not affected: they already need counts covering 7 days
and 14 days of records ([decision 0011](decisions/0011-reliable-stock-levels.md)).
The usage response gains one field, `tooSoon`. There is no migration and no
permission change. Going back is reverting the change; no data is written.

## Tests

[`tests/stock-usage.mjs`](../tests/stock-usage.mjs), existing checks unchanged:
- no daily figure at the moment of the first use, or 3 minutes, 1 hour, 1 day,
  or one hour short of 7 days after it;
- a figure at exactly 7 days;
- no use, or a net return, is not "too soon";
- counts covering 7 days are enough, however recent the first recorded use.

With the calculation from before the fix, the new checks fail.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 197 suites |
| `pnpm db:check` | Passed: 57 ordered migrations match the schema; no new migration |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |

## Not covered

- The café's first week shows no everyday use. That is intended.
- The percentage under "Not recorded" still appears after two counts close
  together. It is a comparison, not stretched to a day.
- Hosted use.
