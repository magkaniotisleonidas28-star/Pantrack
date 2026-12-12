# Clover pilot sales import — local evidence, 2026-12-12

[Decision 0018](decisions/0018-clover-pilot-sales-import.md): sales import with
the pilot café's own Clover token on Clover's live system. Local,
mocked-provider evidence only; no Clover account was contacted and the pilot
site was not changed.

## Change

- `src/lib/clover-sync.ts`: `cloverSyncEnabled()` also allows the live system
  when the pilot token is set up; each live run checks the café, its pilot
  token and the merchant (`liveImportAllowed`) before reading anything.
- `src/lib/clover-pilot-import.ts` and `/api/clover` action `startImport`
  (owners only): sets the starting point to now, once, audited as
  `clover.pilot_import_started`. Reads nothing from Clover.
- `clover-connection.tsx`, **Sales import** for a café-token connection:
  "Start importing sales from now" (with a confirm), then "Importing since …",
  last check, paused count, any error, and **Check for sales now**.
- Pilot settings (`wrangler.jsonc` env `pilot`, `scripts/pilot-release.mjs`):
  `PANTRACK_CLOVER_SYNC_ENABLED=enabled` and the `*/10` Clover trigger; the
  release checks require exactly that (plus `*/15` on the stock summary trial).
- No migration.

## Checks

- New `tests/clover-pilot-import.mjs` (pretend live Clover):
  - where import may run: live system only with the pilot token set up;
    sandbox unchanged; off when switched off;
  - before **Start**: the 10-minute check skips the café, **Check for sales
    now** is refused, nothing is read from Clover;
  - who may start: signed-out 401; manager, staff, café Manager/Staff levels,
    non-members and cross-site requests 403; another café refused;
  - start: starting point now, audited once; starting again keeps it;
  - import: a paid sale after the start comes in once (repeated checks add
    nothing); an unpaid order is skipped; an order before the start is not
    even read; an unlinked item waits for review;
  - another café with Clover sign-in tokens on the live system can't start, and
    a starting point put there by hand is refused without reading; moving the
    pilot token to another café stops the pilot café;
  - switching off stops the check and keeps recorded sales.
- `tests/clover-pilot-token.mjs` updated: connecting still sets no starting
  point, and nothing is read before **Start**.
- `tests/pilot-release.mjs` updated: the pilot build needs sales import on and
  only the 10-minute Clover trigger.
- `tests/m2-security.mjs`: `startImport` added to the owner-action matrix
  (cross-company, CSRF and staff refused).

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

- **Deliberate breakages, each caught, then restored:** live system never
  allowed; the per-run café/token check removed; starting again replacing the
  starting point; any live connection allowed to start; the pilot allowed
  without the 10-minute trigger.
- Screen check (Playwright, `playwright-core` with its own Chromium, laptop and
  phone sizes): every `/api/clover` request answered by the test, so the local
  server never contacted Clover. Before: the explanation and **Start importing
  sales from now**; the confirm "Start importing Clover sales from now? Earlier
  sales stay out."; after: "Importing since …", "Last check: not yet" and
  **Check for sales now**, with the notice "Sales import started." No page
  errors, no sideways scrolling.

## Releasing (owner's go-ahead)

1. Merge, then `pnpm deploy:pilot` (dry run) and `pnpm deploy:pilot --deploy`.
2. Apply the schedule: `wrangler triggers deploy --env pilot` (a version
   release doesn't change schedules).
3. The owner chooses **Start importing sales from now** after opening counts.

## Not covered

- Clover's live order list with `modifiedTime` filters has not been read by
  Pantrack yet; the first live check is the real test. A failure is shown on
  the screen and recorded on the café, and stops nothing else.
- Stock deduction rules are unchanged and covered by the existing sales tests.
