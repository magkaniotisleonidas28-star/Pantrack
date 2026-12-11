import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// What to buy on New order (the owner's request, 2026-12-10): the purchasing plan's own amounts,
// only for products that can be ordered, and "Add" never lowers what's already chosen.
mkdirSync('.sites-runtime/order-suggestions', { recursive: true });
await build({
  entryPoints: {
    'order-suggestions-model': 'src/components/workspace/order-suggestions-model.ts',
    inventory: 'src/lib/inventory.ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: '.sites-runtime/order-suggestions',
  alias: { '@': './src' },
  logLevel: 'error',
});
const out = '../.sites-runtime/order-suggestions/';
const { levelSuggestions, orderSuggestions, suggestedAmount, withSuggestions } = await import(
  out + 'order-suggestions-model.js'
);
const { defaultSettings, recommendation } = await import(out + 'inventory.js');

const now = Date.parse('2026-12-10T15:00:00Z');
const counted = new Date(now - 86_400_000).toISOString();
// Uses 2 a day, 2 days' lead time, a week between orders: order up to 18 when at or below 4.
const record = (productId, onHand, extra = {}) => ({
  productId,
  settings: { ...defaultSettings, unit: 'bottle', unitsPerPack: 1, dailyUse: 2, ...extra.settings },
  onHand,
  incoming: extra.incoming ?? 0,
  lastCount: extra.lastCount === undefined ? counted : extra.lastCount,
  updated: counted,
  version: 1,
  estimatedUsed: 0,
  ...(extra.held ? { planningReviewRequired: true } : {}),
});
const product = (id, supplier, extra = {}) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  supplier,
  sku: 'SKU-' + id,
  pack: '750 mL',
  unit: 'bottle',
  price: 1000,
  category: 'Syrups & sauces',
  url: '',
  sample: false,
  ...extra,
});
const orderable = [
  product('vanilla', 'Metro'),
  product('caramel', 'Metro'),
  product('oat', 'Borough', { unit: 'case' }),
  product('beans', 'Borough', { unit: 'bag' }),
];
const records = [
  record('vanilla', 1),
  record('caramel', 10), // enough
  record('oat', 0, { settings: { unitsPerPack: 6 } }),
  record('beans', 2, { lastCount: null }), // never counted: the plan won't guess
  record('cups', 0), // no orderable product (no code or price)
  record('mocha', 0, { held: true }),
];
const list = orderSuggestions(records, orderable, now);
// The same amounts as the purchasing plan.
assert.equal(recommendation(records[0], now).packs, 17);
assert.deepEqual(
  list.map((s) => [s.supplier, s.name, s.packs, s.unit]),
  [
    ['Borough', 'Oat', 3, 'case'],
    ['Metro', 'Vanilla', 17, 'bottle'],
  ],
  'Sorted by supplier then name; enough, uncounted, held and unorderable products left out',
);
// A storage limit lowers the amount, and says so.
const roomy = orderSuggestions(
  [record('vanilla', 1, { settings: { capacity: 6 } })],
  orderable,
  now,
);
assert.deepEqual([roomy[0].packs, roomy[0].limited], [5, true]);
assert.equal(orderSuggestions([], orderable, now).length, 0);

// --- With exact stock: Out or Running low (under 30% of the saved level), back up to the level.
// Amounts in millionths of a mL, as stored; a bottle holds 750 mL.
const mL = (n) => String(BigInt(Math.round(n * 1000)) * 1000n);
const exact = (productId, onHand, extra = {}) => ({
  productId,
  configId: 'c-' + productId,
  dimension: 'volume',
  stockUnitId: 'mL',
  stockUnitLabel: 'mL',
  purchase: {
    label: 'bottle',
    quantity: { minor: mL(750) },
    enteredAmount: null,
    enteredUnitId: null,
  },
  onHand: { minor: mL(onHand) },
  incoming: { minor: mL(extra.incoming ?? 0) },
  estimatedUsed: { minor: '0' },
  version: 1,
  latestCountEffectiveAt: counted,
  ...(extra.noPack ? { purchase: undefined } : {}),
});
const levels = {
  vanilla: { minor: mL(6000) },
  caramel: { minor: mL(6000) },
  oat: { minor: mL(6000) },
};
const byLevel = levelSuggestions(
  [
    exact('vanilla', 1000), // under 1800 of 6000: low; 5000 more is 6⅔ bottles → 7
    exact('caramel', 2000), // 2000 of 6000 is a third: fine
    exact('oat', 0, { incoming: 1500 }), // out, 4500 to go: 6 bottles
    exact('beans', 0), // out, no level: one
    exact('cups', 0), // out, but can't be ordered
  ],
  levels,
  orderable,
  now,
);
assert.deepEqual(
  byLevel.map((s) => [s.name, s.packs]),
  [
    ['Beans', 1],
    ['Oat', 6],
    ['Vanilla', 7],
  ],
);
const none = (records, lv = levels) => levelSuggestions(records, lv, orderable, now).length;
assert.equal(none([exact('oat', 1000, { incoming: 5000 })]), 0, 'already on the way');
assert.equal(none([exact('beans', 0, { incoming: 100 })]), 0, 'out, no level, some on the way');
assert.equal(none([exact('vanilla', 2000)]), 0, 'a third of the level is not low');
assert.equal(
  levelSuggestions([exact('vanilla', 0, { noPack: true })], levels, orderable, now)[0].packs,
  1,
  'no container size: one',
);
assert.equal(
  levelSuggestions([exact('vanilla', 0)], { vanilla: { minor: mL(10_000_000) } }, orderable, now)[0]
    .packs,
  999,
  'never more than an order line allows',
);

// The amount in words.
assert.equal(suggestedAmount({ packs: 1, unit: 'case' }), '1 case');
assert.equal(suggestedAmount({ packs: 3, unit: 'case' }), '3 cases');
assert.equal(suggestedAmount({ packs: 2, unit: 'box' }), '2 boxes');
assert.equal(suggestedAmount({ packs: 2, unit: 'pouch' }), '2 pouches');
assert.equal(suggestedAmount({ packs: 2, unit: ' ' }), '2 packs');

// Adding: at least the suggestion; more already chosen is kept; nothing else changes.
assert.deepEqual(withSuggestions({ milk: 2, vanilla: 20 }, list), {
  milk: 2,
  vanilla: 20,
  oat: 3,
});
assert.deepEqual(withSuggestions({ oat: 1 }, [list[0]]), { oat: 3 });
const before = { oat: 1 };
withSuggestions(before, list);
assert.deepEqual(before, { oat: 1 }, 'the current order is not changed in place');

console.log('Order suggestions: the plan’s amounts, orderable products only, never lowered.');
