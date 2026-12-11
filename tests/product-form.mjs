import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// The first step of adding a product (the owner's request, 2026-12-10): the order unit guessed
// from the name, categories to pick from, and only the name, supplier and how it comes required.
mkdirSync('.sites-runtime/product-form', { recursive: true });
await build({
  entryPoints: ['src/components/workspace/product-form-model.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: '.sites-runtime/product-form',
  alias: { '@': './src' },
  logLevel: 'error',
});
const { ORDER_UNITS, categoryChoices, guessOrderUnit, packHint, readyProduct } =
  await import('../.sites-runtime/product-form/product-form-model.js');

// --- The order unit follows the name.
assert.equal(guessOrderUnit('Vanilla syrup'), 'bottle');
assert.equal(guessOrderUnit('Oat milk'), 'carton');
assert.equal(guessOrderUnit('House espresso beans'), 'bag');
assert.equal(guessOrderUnit('12 oz hot cups'), 'sleeve');
assert.equal(guessOrderUnit('Biscoff spread'), 'jar');
assert.equal(guessOrderUnit('Paper towels'), 'pack');
assert.equal(guessOrderUnit('Ice'), null, 'no guess: nothing is chosen');
assert.equal(guessOrderUnit(''), null);
for (const unit of ['case', 'bottle', 'carton', 'bag', 'box', 'jar', 'pack', 'sleeve'])
  assert.ok(ORDER_UNITS.includes(unit), unit);
// What one holds is a grey example that suits the unit.
assert.equal(packHint('bottle'), 'e.g. 750 mL');
assert.equal(packHint('bag'), 'e.g. 5 lb');
assert.equal(packHint(''), 'e.g. 6 × 1 gal');
assert.equal(packHint('tub'), 'e.g. 6 × 1 gal');

// --- Categories: the café's own and the usual ones, once each, "Other" last.
const choices = categoryChoices(['Dairy', 'dairy', ' Bakery ', '', 'Other', 'Coffee & tea']);
assert.deepEqual(choices, [
  'Bakery',
  'Coffee & tea',
  'Cups & lids',
  'Dairy',
  'Food',
  'Milk & dairy',
  'Paper & cleaning',
  'Syrups & sauces',
  'Other',
]);
assert.equal(categoryChoices([]).at(-1), 'Other');

// --- Saving: only the name, supplier and how it comes are required.
const blank = {
  id: 'p1',
  name: '',
  supplier: '',
  sku: '',
  pack: '',
  unit: '',
  price: 0,
  priceKnown: false,
  category: '',
  url: '',
  sample: false,
};
const filled = {
  ...blank,
  name: ' Vanilla syrup ',
  supplier: 'Metro',
  unit: 'bottle',
  pack: '750 mL',
};
const missing = (product, price = '') => readyProduct(product, price).missing;
assert.match(missing(blank), /name/);
assert.match(missing({ ...filled, supplier: ' ' }), /supplier/);
assert.match(missing({ ...filled, unit: '' }), /how it comes/);
assert.match(missing({ ...filled, pack: '' }), /one bottle holds/);
const ready = readyProduct(filled, '').product;
assert.equal(ready.name, 'Vanilla syrup', 'trimmed');
assert.equal(ready.category, 'Other', 'no category means Other');
assert.equal(ready.sku, '', 'the code can wait');
assert.deepEqual([ready.price, ready.priceKnown], [0, false], 'no price is unknown, not $0');
const priced = readyProduct({ ...filled, category: 'Syrups & sauces' }, '12.5').product;
assert.deepEqual(
  [priced.price, priced.priceKnown, priced.category],
  [1250, true, 'Syrups & sauces'],
);
assert.deepEqual(
  [readyProduct(filled, '0').product.price, readyProduct(filled, '0').product.priceKnown],
  [0, true],
);
for (const bad of ['abc', '-1', '1.234', '100000', '12,50'])
  assert.match(missing(filled, bad), /price/, bad);
assert.equal(readyProduct(filled, '99999.99').product.price, 9999999, 'within the server limit');
// A link must be a web address; none is fine.
assert.match(missing({ ...filled, url: 'metro.com/syrup' }), /link/);
assert.match(missing({ ...filled, url: 'javascript:alert(1)' }), /link/);
assert.equal(
  readyProduct({ ...filled, url: ' https://metro.example/syrup ' }, '').product.url,
  'https://metro.example/syrup',
);
// Anything else on the product is kept.
const kept = readyProduct(
  { ...filled, keepsForDays: 7, contents: { amount: '750', unitId: 'mL' } },
  '',
).product;
assert.deepEqual([kept.keepsForDays, kept.contents], [7, { amount: '750', unitId: 'mL' }]);

console.log('Product form: unit guessed from the name, categories listed, three answers required.');
