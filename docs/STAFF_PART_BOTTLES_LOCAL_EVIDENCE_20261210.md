# Staff count: part bottles — local evidence

Recorded: 2026-12-10. Branch: `workstream-c/staff-part-bottles`. Step 2 of the
four fixes the owner asked for after using the site (2026-12-10), after
[step 1](STAFF_UNITS_LOCAL_EVIDENCE_20261210.md). **No migration.** The owner
approved the screen in a live local preview on 2026-12-10. Local evidence only:
no hosted site or data was touched, and nothing was deployed.

## What changed

- **Counting a measured product bought in containers** (syrup in bottles, milk
  in cartons, beans in bags) from the Staff stock list now asks for:
  - **Full bottles**, a whole number, with what one holds beneath ("holds
    25.4 fl oz", in everyday units, never pumps);
  - **An open bottle**: four large taps, **None**, **¼ left**, **½ left** and
    **¾ left**. Quarters only, as the owner chose.
  Before, Staff typed loose units in the stock unit (for a pumped syrup, loose
  pumps).
- **Saved the manager's way.** The count goes as full containers plus the chosen
  share of one, worked out exactly as the manager count's "An open bottle"
  choice (`fractionOfPack`). The "Are you sure?" check for counts far from what
  Pantrack expects is unchanged.
- **Unchanged:** products counted as items (cups in sleeves) keep full packs
  plus a loose-items box; products without a container size keep "How many".
  The manager count keeps its "Exact amount" option.
- **No server change.** Staff could already send a whole-package count with a
  remainder (decision 0013, step S5a); nothing else is allowed to Staff.

Files: [`staff-amounts.ts`](../src/lib/staff-amounts.ts) (`countsOpenContainer`,
`openContainerRemainder`), the Staff count form (`staff-stock-count.tsx`), the
Staff screen (`employee-workspace.tsx`, passing the café's everyday units) and
`staff-home.css` (the row of four taps, existing button styles).

**Compatibility and rollback.** Counts are saved in the same form as before;
rolling back restores the loose-units box.

## Verification

| Check | Result |
| --- | --- |
| `node tests/staff-amounts.mjs` (open-container cases added) | Passed |
| `node tests/staff-counts.mjs` (a Staff count of 2½ bottles through the route added) | Passed |
| `session-levels`, `unit-preferences` | Passed |
| Deliberate breakages | 6 of 6 caught (see below) |
| Browser check (Playwright, local preview) | Passed (see below) |
| `pnpm typecheck` | passed |
| `pnpm test` | passed (226 suites) |
| `pnpm db:check` | passed (71 ordered migrations) |
| `pnpm build` | passed |
| `pnpm db:migrate:local` | passed (nothing to apply) |
| `pnpm test:local` | passed |
| `pnpm products:check` | passed |
| `pnpm a8:check:browser` | passed |

The tests cover which products are counted by quarters (measured products in
containers; not items, no container, or a container of nothing), ¼, ½ and ¾ of
750 mL and of 2 lb, "None", the unit the share is sent in, and a Staff count of
2 bottles and ½ through the real route saving 1,875 mL.

**Deliberate breakages, each caught, then restored:** items counted in
quarters; no container check; a container of nothing allowed; the share sent in
the stock unit; the chosen quarter ignored; no refusal for items.

**Browser check.** On this computer's local preview, as Staff in the fictional
café from step 1. The Playwright MCP browser can't start here (it is set to
Google Chrome, which isn't installed), so the check used `playwright-core` with
its own Chromium, at tablet (1024 px) and phone (390 px) sizes:
- Vanilla syrup's count showed "Full bottles (holds 25.4 fl oz)" and the four
  taps. 2 full and ½ left sent 2 bottles plus 375.58 mL, saved, and the list
  showed "2½ bottles · 63.5 fl oz".
- Espresso beans: "Full bags (holds 5 lb)"; 1 full and ¼ left saved as
  "1¼ bags · 6.25 lb".
- Saving with nothing entered: "Enter what you counted. Enter 0 if there is
  none."
- No sideways scrolling and no page errors. The preview data was then put back
  for the owner, who approved the screen.
