# Mark all other Clover items Not tracked — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One owner/manager action marks every unlinked Clover menu item Not tracked.

**Architecture:** The existing Not tracked route gains two actions that read the Clover menu on the server through `cloverPosAdapter.catalog` and, for marking, write every new mark plus its change-log row with set-based SQL. The Clover screen's Sales import section and the Sort them out list get one shared button component.

**Tech Stack:** TypeScript, vinext on Cloudflare Workers, D1 (SQLite), zod, esbuild-bundled `.mjs` tests on `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-12-clover-mark-all-not-tracked-design.md`

## Global Constraints

- Items only: never write `kind='option'` rows in bulk.
- Owners and managers only (route family `clover-not-tracked`, permission `operate`); Staff, other companies and signed-out users get 403/401.
- The server reads the menu itself; the request body carries only `companyId` and `action`.
- At most 10 menu pages of 100; more than 1,000 items or any Clover error marks nothing.
- Database writes for marking use a fixed number of statements, independent of menu size (D1 per-request query limit).
- Each new mark gets one `clover_not_tracked_changes` row (`action='mark'`, actor = signed-in email); repeating marks nothing and logs nothing.
- Screen text short (≤12-word hints); existing button styles only; no migration.

## Review Focus

- Menu with exactly 100 items on the last page → reads one more (empty) page, still succeeds.
- A Clover item already marked Not tracked → counted as `alreadyMarked`, not re-logged.
- An item linked between count and mark → not marked (mark re-reads links in SQL).
- Clover returns hidden/deleted items → skipped, as in the menu read.
- Clover unreachable mid-way → nothing marked, error shown.

---

### Task 1: Server actions `countUnlinkedItems` and `markUnlinkedItems`

**Files:**
- Modify: `src/lib/d1-clover-not-tracked.ts` (add `markItems`)
- Create: `src/lib/clover-menu-items.ts` (`readCloverMenuItems`)
- Modify: `src/app/api/clover/not-tracked/route.ts` (two actions)
- Test: `tests/clover-mark-all-not-tracked.mjs` (new; harness copied from `tests/clover-not-tracked.mjs`)

**Interfaces:**
- Produces: `readCloverMenuItems(companyId: string): Promise<{ id: string; name: string }[]>` — pages `cloverPosAdapter.catalog(companyId,'items',offset)` until `nextOffset===null`; throws `UserFacingError('Your Clover menu has more than 1,000 items.')` past 10 pages.
- Produces: `D1CloverNotTracked.markItems(scope: CloverScope, items: {externalId:string;name:string|null}[], actor: string): Promise<number>` — one `db.batch` of two statements: insert from `json_each(?)` where not mapped in `clover_item_mappings` and not already marked; then insert change rows for rows with `marked_at=at AND marked_by=actor` joined to the same JSON (change ids supplied in the JSON). Returns rows inserted.
- Produces: POST `/api/clover/not-tracked` `{companyId, action:'countUnlinkedItems'}` → `{ toMark:number, linked:number, alreadyMarked:number }`; `{companyId, action:'markUnlinkedItems'}` → `{ ok:true, marked:number }`. Body schema becomes a discriminated union keeping the existing `mark`/`unmark` shape.

- [ ] **Step 1: Write the failing test** — mocked Clover `/items` returns 3 pages (100 + 100 + 5 items, including `LATTE` (linked), `GIFT` (already marked), one `hidden:true`, one `deleted:true`). Assertions: signed out 401; employee 403; owner-b on company a 403; manager `countUnlinkedItems` → `{toMark:201, linked:1, alreadyMarked:1}`; manager `markUnlinkedItems` → `{marked:201}`; `clover_not_tracked` has 202 item rows, none for `LATTE`, none `kind='option'`; change log has exactly 201 new `mark` rows by `manager@example.test`; second call → `{marked:0}` and no new log rows; a Clover 500 on page 2 → 400 and no new rows; a held sale waiting only on a newly marked item shows in `readySales` of the GET view; count of `db.prepare` calls during `markUnlinkedItems` ≤ 6.
- [ ] **Step 2: Run** `node tests/clover-mark-all-not-tracked.mjs` — expected FAIL (unknown action → 400).
- [ ] **Step 3: Implement** the three Interfaces above.
- [ ] **Step 4: Run** the new test and `node tests/clover-not-tracked.mjs` — expected both PASS.
- [ ] **Step 5: Commit** `feat(clover): mark every unlinked Clover item Not tracked in one step`.

### Task 2: The button on both screens

**Files:**
- Modify: `src/components/workspace/clover-sales-status.tsx` (add `MarkAllNotTracked`, use it at the top of the Sort them out list)
- Modify: `src/components/workspace/clover-connection.tsx` (use it in the Sales import section)

**Interfaces:**
- Consumes: the two POST actions from Task 1.
- Produces: `MarkAllNotTracked({ companyId, onDone }: { companyId: string; onDone: () => Promise<void> | void })`.

- [ ] **Step 1: Implement** — button "Mark all others Not tracked" (outline, size sm). Press → `countUnlinkedItems`; if `toMark===0` notice "Every other item is already Not tracked."; else `window.confirm(\`Mark ${toMark} Clover items Not tracked? Your ${linked} linked items keep coming off stock.\`)` → `markUnlinkedItems` → notice `Marked ${marked} items Not tracked.` → `onDone()`. Errors show in `role="alert"`.
- [ ] **Step 2: Verify** `pnpm typecheck` and the project's eslint on both files — no errors.
- [ ] **Step 3: Browser check** (Playwright, local preview, mocked/fictional data) — both places show the button; confirm text has the counts; after marking, the paused-sale banner shows sales ready to try again.
- [ ] **Step 4: Commit** `feat(clover): Mark all others Not tracked button`.

### Task 3: Evidence and full pipeline

- [ ] Evidence note `docs/CLOVER_MARK_ALL_NOT_TRACKED_LOCAL_EVIDENCE_20261212.md`, `CURRENT_STATUS.md` and plain-language entries; deliberate-breakage run on Task 1's test.
- [ ] Stage everything; run the full pipeline (`.dev.vars` preview switches off for `test:local`).
- [ ] Owner preview approval, then PR.
