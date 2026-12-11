import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// How Staff screens word amounts (the owner's request, 2026-12-10): unit names, never their codes;
// a product's pump (or scoop) first when it has one, with the everyday amount beside it; stock in
// containers first, as on the manager's stock list.
mkdirSync('.sites-runtime/staff-amounts', { recursive: true });
await build({
  entryPoints: [
    'src/lib/staff-amounts.ts',
    'src/lib/inventory-quantities.ts',
    'src/lib/unit-preferences.ts',
  ],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: '.sites-runtime/staff-amounts',
  logLevel: 'error',
});
const out = '../.sites-runtime/staff-amounts/';
const { staffRecipeAmount, staffStockAmount, countsOpenContainer, openContainerRemainder } =
  await import(out + 'staff-amounts.js');
const { curatedUnit, customUnit, toCanonical } = await import(out + 'inventory-quantities.js');
const { measureFactor } = await import(out + 'unit-preferences.js');

const scope = (productId) => ({ companyId: 'a', productId });
const q = (amount, unitId, productId = 'p') =>
  toCanonical(amount, curatedUnit(unitId), scope(productId));
const pump = (productId, amount = '0.5', label = 'pump') =>
  customUnit({
    ...scope(productId),
    id: `${productId}-pump`,
    version: 1,
    label,
    ...measureFactor(amount, 'fl_oz_us'),
  });
/** A stock record as Staff receive it: no prices. */
const record = (productId, measurementUnit, purchase) => ({
  productId,
  configId: 'c',
  dimension: measurementUnit.dimension,
  stockUnitId: measurementUnit.id,
  stockUnitLabel: measurementUnit.kind === 'custom' ? measurementUnit.label : measurementUnit.id,
  measurementUnit,
  ...(purchase
    ? {
        purchase: {
          label: purchase.label,
          quantity: purchase.quantity,
          enteredAmount: null,
          enteredUnitId: null,
        },
      }
    : {}),
  onHand: purchase?.onHand ?? q('0', 'mL', productId),
  incoming: q('0', 'mL', productId),
  estimatedUsed: q('0', 'mL', productId),
  version: 1,
  latestCountEffectiveAt: null,
});
const amount = (productId, quantity, unit, rec, system = 'us') =>
  staffRecipeAmount({ productId, quantity, unit }, rec, system);

// --- Unit names, never codes, when a product has no pump.
const milk = record('milk', curatedUnit('fl_oz_us'));
assert.deepEqual(amount('milk', 8, 'fl_oz_us', milk), { main: '8 fl oz', also: null });
assert.deepEqual(
  amount('milk', 8, 'fl_oz_us', undefined),
  { main: '8 fl oz', also: null },
  'stock not counted',
);
assert.deepEqual(
  amount('beans', 18, 'g', undefined),
  { main: '18 g', also: null },
  'grams stay grams',
);
assert.deepEqual(amount('beans', 0.6, 'oz_mass', undefined), { main: '0.6 oz', also: null });
assert.deepEqual(amount('milk', 1.5, 'cup_us', undefined), { main: '1.5 cup', also: null });
assert.deepEqual(amount('tea', 2, 'tsp_us', undefined), { main: '2 tsp', also: null });
assert.deepEqual(amount('ice', 1, 'each', undefined), { main: '1 each', also: null });
// Words from older recipes, and unknown codes, are shown as written.
assert.deepEqual(amount('espresso', 2, 'shots', undefined), { main: '2 shots', also: null });

// --- Pumps first, with the amount as written beside them.
const vanilla = record('vanilla', pump('vanilla'));
assert.deepEqual(amount('vanilla', 1, 'fl_oz_us', vanilla), { main: '2 pumps', also: '1 fl oz' });
assert.deepEqual(amount('vanilla', 0.5, 'fl_oz_us', vanilla), {
  main: '1 pump',
  also: '0.5 fl oz',
});
assert.deepEqual(amount('vanilla', 0.75, 'fl_oz_us', vanilla), {
  main: '1½ pumps',
  also: '0.75 fl oz',
});
assert.deepEqual(amount('vanilla', 0.25, 'fl_oz_us', vanilla), {
  main: '½ pump',
  also: '0.25 fl oz',
});
assert.deepEqual(amount('vanilla', 0.125, 'fl_oz_us', vanilla), {
  main: '¼ pump',
  also: '0.125 fl oz',
});
// A recipe written in pumps: pumps, with the everyday amount (US or metric) beside them.
assert.deepEqual(amount('vanilla', 3, 'vanilla-pump', vanilla), {
  main: '3 pumps',
  also: '1.5 fl oz',
});
assert.deepEqual(amount('vanilla', 1.5, 'vanilla-pump', vanilla), {
  main: '1½ pumps',
  also: '0.75 fl oz',
});
assert.deepEqual(amount('vanilla', 2, 'vanilla-pump', vanilla, 'metric'), {
  main: '2 pumps',
  also: '29.57 mL',
});
// A metric amount that isn't a whole quarter of a pump shows its decimals; nothing is rounded away.
assert.deepEqual(amount('vanilla', 20, 'mL', vanilla), { main: '1.35 pumps', also: '20 mL' });
// Another measure name ("scoop") is used as named.
const matcha = record('matcha', pump('matcha', '1', 'scoop'));
assert.deepEqual(amount('matcha', 2, 'fl_oz_us', matcha), { main: '2 scoops', also: '2 fl oz' });
// A measure in another dimension (grams for a pumped syrup) isn't converted.
assert.deepEqual(amount('vanilla', 10, 'g', vanilla), { main: '10 g', also: null });
// Another product's pump code isn't treated as this product's pump.
assert.deepEqual(amount('vanilla', 2, 'caramel-pump', vanilla), {
  main: '2 caramel-pump',
  also: null,
});
for (const [p, n, u, r] of [
  ['milk', 8, 'fl_oz_us', milk],
  ['vanilla', 1, 'fl_oz_us', vanilla],
  ['vanilla', 3, 'vanilla-pump', vanilla],
]) {
  const shown = amount(p, n, u, r);
  assert.doesNotMatch(`${shown.main} ${shown.also}`, /_us|_mass|fl_oz/, 'no unit codes');
}

// --- Stock: containers first, then the everyday amount, as on the manager's list.
const bottle = q('750', 'mL', 'vanilla');
const syrup = record('vanilla', pump('vanilla'), {
  label: 'bottle',
  quantity: bottle,
  onHand: q('1875', 'mL', 'vanilla'),
});
assert.deepEqual(staffStockAmount(syrup, 'us'), { main: '2½ bottles', also: '63.4 fl oz' });
assert.deepEqual(staffStockAmount(syrup, 'metric'), { main: '2½ bottles', also: '1.88 L' });
const roughly = record('vanilla', pump('vanilla'), {
  label: 'bottle',
  quantity: bottle,
  onHand: q('1000', 'mL', 'vanilla'),
});
assert.equal(staffStockAmount(roughly, 'us').main, 'about 1¼ bottles');
const loose = record('milk', curatedUnit('fl_oz_us'), undefined);
loose.onHand = q('64', 'fl_oz_us', 'milk');
assert.deepEqual(
  staffStockAmount(loose, 'us'),
  { main: '64 fl oz', also: null },
  'no container size: the everyday amount',
);
const beans = record('beans', curatedUnit('g'), {
  label: 'bag',
  quantity: q('2', 'lb', 'beans'),
  onHand: q('0', 'g', 'beans'),
});
assert.deepEqual(staffStockAmount(beans, 'us'), { main: '0 bags', also: '0 oz' });

// --- Counting (step 2): measured products in containers take ¼, ½ or ¾ of the open one.
assert.equal(countsOpenContainer(syrup), true, 'syrup in bottles, measured in pumps');
assert.equal(countsOpenContainer(beans), true, 'beans in bags, measured in grams');
assert.equal(countsOpenContainer(loose), false, 'no container size');
const cups = record('cups', curatedUnit('each'), {
  label: 'sleeve',
  quantity: q('50', 'each', 'cups'),
});
assert.equal(countsOpenContainer(cups), false, 'items are counted loose, not in quarters');
const empty = record('vanilla', pump('vanilla'), {
  label: 'bottle',
  quantity: q('0', 'mL', 'vanilla'),
});
assert.equal(countsOpenContainer(empty), false, 'a container of nothing');
assert.throws(() => openContainerRemainder(cups, 2));
const left = (rec, quarters) => openContainerRemainder(rec, quarters);
assert.deepEqual(left(syrup, 0), { remainder: '0', remainderUnitId: 'mL' });
assert.deepEqual(left(syrup, 2), { remainder: '375', remainderUnitId: 'mL' }, 'half of 750 mL');
assert.deepEqual(left(syrup, 1), { remainder: '187.5', remainderUnitId: 'mL' });
assert.deepEqual(left(syrup, 3), { remainder: '562.5', remainderUnitId: 'mL' });
assert.deepEqual(left(beans, 2), { remainder: '453.59237', remainderUnitId: 'g' }, 'half of 2 lb');

console.log('Staff amounts: unit names, pumps first, containers and open containers passed.');
