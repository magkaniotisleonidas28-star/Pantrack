import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// Products and Stock combined (2026-12-07): setting up a product's stock starts from the pack
// typed in its buying details, so step 2 of Add product doesn't ask again what step 1 said.
const out = '.sites-runtime/product-pack-guess';
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['src/components/workspace/stock-entry-model.ts'],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
  alias: { '@': './src' },
});
const m = await import(`../${out}/bundle.mjs`);

for (const [pack, unit, expected] of [
  ['4 × 1 gallon', 'case', { container: null, amount: '1', unitId: 'gallon_us' }],
  ['12 × 32 fl oz', 'case', { container: null, amount: '32', unitId: 'fl_oz_us' }],
  ['6 x 750 ml', 'case', { container: null, amount: '750', unitId: 'mL' }],
  ['12 × 1 quart / case', 'case', { container: null, amount: '1', unitId: 'quart_us' }],
  ['36 × 1 lb', 'case', { container: null, amount: '1', unitId: 'lb' }],
  ['5 lb bag', 'bag', { container: 'bag', amount: '5', unitId: 'lb' }],
  ['2.5 kg', 'bag', { container: null, amount: '2.5', unitId: 'kg' }],
  ['1,000 cups', 'case', { container: 'case', amount: '1000', unitId: 'each' }],
  ['4,000 napkins', 'case', { container: 'case', amount: '4000', unitId: 'each' }],
  ['500 bags', 'case', { container: 'case', amount: '500', unitId: 'each' }],
]) {
  assert.deepEqual(m.packFromCatalog(pack, unit), expected, pack);
}
for (const pack of ['', 'one big tub', 'assorted', '12 × 1 widget'])
  assert.equal(m.packFromCatalog(pack, 'case'), null, pack);

// Step 2's starting answers: what's in one container, and recipes in the café's everyday units.
const milk = m.stockEntryDefaults(undefined, 'Almond milk', 'us', 'u1', {
  pack: '6 × 32 fl oz',
  unit: 'case',
});
assert.equal(milk.pack, 'carton');
assert.equal(milk.packAmount, '32');
assert.equal(milk.contentUnitId, 'fl_oz_us');
assert.equal(milk.dimension, 'volume');
const beans = m.stockEntryDefaults(undefined, 'House espresso blend', 'metric', 'u1', {
  pack: '5 lb bag',
  unit: 'bag',
});
assert.equal(beans.pack, 'bag');
assert.equal(beans.packAmount, '5');
assert.equal(beans.contentUnitId, 'lb');
assert.equal(beans.dimension, 'mass');
assert.equal(beans.unit, 'g', 'Recipes in grams for a metric café');
const cups = m.stockEntryDefaults(undefined, '12 oz hot cups', 'us', 'u1', {
  pack: '1,000 cups',
  unit: 'case',
});
assert.deepEqual([cups.pack, cups.packAmount, cups.unit], ['case', '1000', 'each']);
// No pack it can read: the name-based guess, as before.
const before = m.stockEntryDefaults(undefined, 'Oat milk', 'us', 'u1');
assert.deepEqual(
  m.stockEntryDefaults(undefined, 'Oat milk', 'us', 'u1', { pack: 'assorted', unit: 'case' }),
  before,
);
console.log("PASS: a product's pack from its buying details starts its stock setup.");
