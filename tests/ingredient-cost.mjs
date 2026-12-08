import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// Costs step C1: a product's cost per unit from its price per order unit and what that holds.
const out = '.sites-runtime/ingredient-cost';
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['src/lib/ingredient-cost.ts'],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
});
const c = await import(`../${out}/bundle.mjs`);
const product = (price, pack, unit = 'case', extra = {}) => ({ price, pack, unit, ...extra });
const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < 1e-9 * Math.max(1, expected), `${what}: ${actual}`);

// The sample products' own prices and packs.
const milk = c.ingredientCost(product(2400, '4 × 1 gallon'), 'volume');
assert.equal(milk.unitId, 'gallon_us');
near(milk.cents, 600, 'milk per gallon');
near(milk.centsPerBase, 600 / 3785.411784, 'milk per mL');
assert.equal(c.costText(milk), '$6.00 per gallon');
// Stocked in cartons, the same case is 4 items.
const cartons = c.ingredientCost(product(2400, '4 × 1 gallon'), 'count');
assert.deepEqual([cartons.unitId, cartons.cents], ['each', 600]);
assert.equal(c.costText(cartons), '$6.00 each');
const beans = c.ingredientCost(product(6200, '5 lb bag', 'bag'), 'mass');
near(beans.cents, 1240, 'beans per lb');
assert.equal(c.costText(beans), '$12.40 per lb');
near(beans.centsPerBase, 1240 / 453.59237, 'beans per g');
const cups = c.ingredientCost(product(7400, '1,000 cups'), 'count');
near(cups.cents, 7.4, 'a cup');
assert.equal(c.costText(cups), '$0.074 each');
const syrup = c.ingredientCost(product(4800, '6 × 750 ml'), 'volume');
near(syrup.cents, 4800 / 4500, 'syrup per mL');
assert.equal(c.costText(syrup), '$0.0107 per mL');
// mL and g show in the café's everyday units.
assert.equal(c.costText(c.everydayCost(syrup, 'us')), '$0.315 per fl oz');
assert.equal(c.costText(c.everydayCost(syrup, 'metric')), '$10.67 per L');
const sugar = c.ingredientCost(product(2100, '2 × 5 kg'), 'mass');
assert.equal(c.costText(sugar), '$2.10 per kg');
assert.equal(
  c.costText(c.everydayCost(c.ingredientCost(product(500, '500 g bag', 'bag')), 'us')),
  '$0.283 per oz',
);
assert.equal(c.everydayCost(milk, 'metric'), milk, 'Gallons stay gallons');
// Before stock is set up, the pack decides how it's measured.
assert.equal(c.ingredientCost(product(2400, '4 × 1 gallon')).unitId, 'gallon_us');

// No cost without a price, or when Pantrack can't tell what the case holds.
assert.equal(c.ingredientCost(product(2400, '4 × 1 gallon', 'case', { priceKnown: false })), null);
assert.equal(c.ingredientCost(product(0, '4 × 1 gallon')), null);
assert.equal(c.ingredientCost(product(2400, 'assorted')), null);
// A volume pack for a product stocked by weight doesn't fit.
assert.equal(c.ingredientCost(product(2400, '4 × 1 gallon'), 'mass'), null);
// The owner's answer wins, and must fit how it's stocked.
const told = product(2400, 'assorted', 'case', { contents: { amount: '4', unitId: 'gallon_us' } });
near(c.ingredientCost(told, 'volume').cents, 600, 'told per gallon');
assert.equal(c.ingredientCost(told, 'mass'), null);
assert.deepEqual(c.orderUnitContents(product(2400, '12 × 32 fl oz')), {
  amount: '384',
  unitId: 'fl_oz_us',
});

// Money words.
assert.equal(c.costText({ cents: 1250, unitId: 'lb', centsPerBase: 0 }), '$12.50 per lb');
assert.equal(c.costText({ cents: 45, unitId: 'fl_oz_us', centsPerBase: 0 }), '$0.45 per fl oz');
assert.equal(c.costText({ cents: 12.5, unitId: 'each', centsPerBase: 0 }), '$0.125 each');
console.log('PASS: ingredient cost per unit from price and pack, or the owner’s answer.');
