# Clearer Sales history — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sales history names each sale's items, shows what came off stock, counts today's sales, hides replaced copies and pages back 50 at a time.

**Architecture:** A D1 reader builds a page of sales with per-line status and product amounts from stored events, links, Not tracked marks and the saved consumption result; the sales events route serves it to owners and managers; `SaleRow` renders names and a details panel.

**Tech Stack:** TypeScript, vinext on Cloudflare Workers, D1, esbuild-bundled `.mjs` tests on `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-12-sales-history-details-design.md`

## Global Constraints

- No migration; no change to how sales are applied or to Staff responses.
- Owners and managers only for details (anonymous 401, Staff 403, other café 403).
- Query count per page fixed, except one mapping lookup per distinct option on paused sales.
- Names: recipe (version used if applied) → Not tracked mark name → `Clover item CODE` / `Option CODE`.
- Screen text short; existing styles; amounts in the café's units (`formatEveryday`).

## Review Focus

- An applied sale whose line was Not tracked → shows Not tracked, not Taken.
- An order with a replaced copy → listed once, counted once.
- A Clover order Pantrack couldn't read (no lines) → says so instead of an empty list.
- Paging with equal `received_at` → no sale repeated or skipped.
- A product without a name → "A product", never blank.

---

### Task 1: `salesHistoryPage` and `saleDetails`

**Files:** Create `src/lib/d1-sales-history.ts`; Test `tests/sales-history-details.mjs` (harness from `tests/clover-not-tracked.mjs`).

**Interfaces (produces):**
- `type SaleLineStatus = 'taken' | 'linked' | 'not_tracked' | 'waiting'`
- `type SaleDetail = { items: { name: string; quantity: string; status: SaleLineStatus; options: { name: string; status: SaleLineStatus }[] }[]; used: { productId: string; name: string; dimension: UnitDimension; minor: string }[]; unreadable: boolean }`
- `saleDetails(db, companyId, eventKeys: string[]): Promise<Record<string, SaleDetail>>`
- `salesHistoryPage(db, companyId, { limit: number; before?: string; since?: string }): Promise<{ sales: (SalesStatusSummary & { detail: SaleDetail })[]; nextBefore: string | null; today: { sales: number; taken: number; paused: number } | null }>`

- [ ] Write the failing test (applied Clover latte, held mixed order with unknown option and a Not tracked item, gift-only, a revised order, a manual sale, an unknown item; names, statuses, amounts, today counts, paging, no replaced copies).
- [ ] Run — FAIL (module missing). Implement. Run — PASS. Commit.

### Task 2: Route

**Files:** Modify `src/app/api/sales/events/route.ts`; extend the Task 1 test.

- [ ] `GET ?view=history&before=&since=` → `{ enabled, sales, nextBefore, today, measurementSystem }` for owners and managers; Staff 403; default GET adds `details` for its events. Test 401/403/403 and shapes. Commit.

### Task 3: Screens

**Files:** Modify `src/components/workspace/sales-exceptions.tsx`, `sales-panel.tsx`, `sales-review.css`.

- [ ] `SaleRow` takes `detail?` and `system?`: title from item names, subtitle time · source · order code, details panel. Sales history uses the new view with summary and **Show more**; Recent sales hides replaced copies and counts Show all from what it lists. Browser check on a local preview. Commit.

### Task 4: Evidence, pipeline, preview, PR.
