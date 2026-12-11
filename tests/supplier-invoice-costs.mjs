import assert from 'node:assert/strict';
import { invoiceHarness } from './helpers/invoice-harness.mjs';

// R4d (decision 0017): an invoice compared with the café's prices and that day's recorded
// deliveries ("Price went up", "Billed more than arrived"), and confirming that updates only the
// ticked prices, each recorded with the price it replaced. Products not counted in stock skip the
// delivery check (owner, 2026-12-10). A retried confirm makes no second change; a price edited
// since it was shown is refused; Staff and other cafés never see the café's prices.
const h = await invoiceHarness(
  'supplier-invoice-costs',
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/invoice-comparison';
export * from '../../src/lib/d1-supplier-invoices';
export * from '../../src/lib/d1-supplier-invoice-lines';
export { D1InventoryManagementService } from '../../src/lib/d1-inventory-management';
export { GET, POST } from '../../src/app/api/invoices/route';`,
);
const { m, sql, db, call, staff, manager, owner, other } = h;

// --- Units: the buying unit (or blank), its short forms, measures, or nothing Pantrack guesses.
const caseOf = { unit: 'case' };
assert.deepEqual(m.lineUnit('', caseOf), { kind: 'buying' }, 'blank is the buying unit');
assert.deepEqual(m.lineUnit(null, caseOf), { kind: 'buying' });
for (const word of ['case', 'Cases.', 'CS', 'cs.'])
  assert.deepEqual(m.lineUnit(word, caseOf), { kind: 'buying' }, word);
assert.deepEqual(m.lineUnit('sleeves', { unit: 'box' }, { purchaseLabel: 'sleeve' }), {
  kind: 'buying',
});
assert.deepEqual(m.lineUnit('gal', caseOf), { kind: 'measure', unitId: 'gallon_us' });
// R4h: a measure written another way is still the buying unit it names.
assert.deepEqual(m.lineUnit('gal', { unit: 'gallon' }), { kind: 'buying' }, 'gal is a gallon');
assert.deepEqual(m.lineUnit('Qt.', { unit: 'quart' }), { kind: 'buying' }, 'qt is a quart');
assert.deepEqual(m.lineUnit('gal', { unit: 'case' }, { purchaseLabel: 'gallon' }), {
  kind: 'buying',
});
assert.deepEqual(m.lineUnit('qt', { unit: 'gallon' }), { kind: 'measure', unitId: 'quart_us' });
assert.deepEqual(m.lineUnit('Gallons', caseOf), { kind: 'measure', unitId: 'gallon_us' });
assert.deepEqual(m.lineUnit('fl oz', caseOf), { kind: 'measure', unitId: 'fl_oz_us' });
assert.deepEqual(m.lineUnit('lbs.', caseOf), { kind: 'measure', unitId: 'lb' });
assert.deepEqual(m.lineUnit('ea', caseOf), { kind: 'measure', unitId: 'each' });
assert.deepEqual(m.lineUnit('ea', { unit: 'each' }), { kind: 'buying' });
assert.equal(m.lineUnit('bottle', caseOf), null, 'an unknown unit is not guessed');
assert.equal(m.lineUnit('ct', caseOf), null, '"ct" means count or carton: not guessed');

// --- The comparison on its own.
const item = (id, extra = {}) => ({
  id,
  name: id,
  unit: 'case',
  pack: '',
  price: 2400,
  ...extra,
});
const line = (productId, quantity, unitPrice, extra = {}) => ({
  description: productId ?? 'Fee',
  quantity,
  unit: 'case',
  unitPrice,
  lineTotal: Math.round(quantity * unitPrice),
  productId,
  notStock: false,
  ...extra,
});
const compare = (lines, products, stock = {}, arrived = {}) =>
  m.compareInvoice({
    lines,
    products: new Map(products.map((p) => [p.id, p])),
    stock: new Map(Object.entries(stock)),
    arrived: new Map(Object.entries(arrived).map(([k, v]) => [k, BigInt(v)])),
  });
const priceOf = (lines, product, stock) => compare(lines, [product], stock).products[0].price;

// Prices per buying unit: same unit, or a measure through what one holds.
assert.deepEqual(priceOf([line('a', 2, 2600)], item('a')), { kind: 'up', from: 2400, to: 2600 });
assert.deepEqual(priceOf([line('a', 2, 2300)], item('a')), { kind: 'down', from: 2400, to: 2300 });
assert.deepEqual(priceOf([line('a', 2, 2400)], item('a')), { kind: 'same', from: 2400, to: 2400 });
assert.deepEqual(priceOf([line('a', 2, 2400)], item('a', { price: null })), {
  kind: 'new',
  from: null,
  to: 2400,
});
const milk = item('milk', { pack: '4 × 1 gallon' });
assert.deepEqual(
  priceOf([line('milk', 8, 650, { unit: 'gal' })], milk),
  { kind: 'up', from: 2400, to: 2600 },
  '$6.50 a gallon is $26.00 a case of 4 × 1 gallon (the pack, as costs read it)',
);
const beans = item('beans', { unit: 'bag', pack: '5 lb bag', price: 6200 });
assert.deepEqual(priceOf([line('beans', 10, 1300, { unit: 'lb' })], beans), {
  kind: 'up',
  from: 6200,
  to: 6500,
});
assert.deepEqual(
  priceOf([line('milk', 8, 650, { unit: 'gal' })], milk, {
    milk: { dimension: 'volume', purchaseMinor: String(5 * 3785411784), purchaseLabel: 'case' },
  }),
  { kind: 'up', from: 2400, to: 3250 },
  'the stock set-up says what a case holds (5 gallons here), ahead of the pack',
);
assert.deepEqual(
  priceOf([line('milk', 1, 2400), line('milk', 4, 600, { unit: 'gallon' })], milk),
  { kind: 'same', from: 2400, to: 2400 },
  'a case and four gallons at the same price agree',
);
assert.deepEqual(priceOf([line('milk', 1, 2400), line('milk', 1, 2500)], milk), {
  kind: 'two_prices',
});
assert.deepEqual(
  priceOf([line('milk', 2, 2600), line('milk', 1, 0, { lineTotal: 0 })], milk),
  { kind: 'up', from: 2400, to: 2600 },
  'a free line says nothing about the price',
);
assert.deepEqual(priceOf([line('a', 8, 650, { unit: 'gal' })], item('a')), { kind: 'unit' });
assert.deepEqual(priceOf([line('a', 2, 600, { unit: 'bottle' })], item('a')), { kind: 'unit' });
assert.deepEqual(priceOf([line('a', 2, null)], item('a')), { kind: 'none' });
assert.deepEqual(priceOf([line('a', 1, 10_000_001)], item('a')), { kind: 'none' }, 'too high');

// Deliveries, in stock minor units: the stock set-up says what a case holds.
const oatStock = { dimension: 'count', purchaseMinor: '12', purchaseLabel: 'case' };
const gallon = 3785411784;
const milkStock = { dimension: 'volume', purchaseMinor: String(4 * gallon), purchaseLabel: 'case' };
const deliveryOf = (lines, product, setup, arrived) =>
  compare(lines, [product], setup ? { [product.id]: setup } : {}, { [product.id]: arrived ?? 0 })
    .products[0].delivery;
assert.deepEqual(deliveryOf([line('oat', 2, 3850)], item('oat')), { kind: 'not_counted' });
assert.deepEqual(
  deliveryOf([line('oat', 6, 3850)], item('oat'), oatStock, 0),
  { kind: 'checked', billed: 6, arrived: 0, more: true },
  'no delivery recorded that day',
);
assert.deepEqual(deliveryOf([line('oat', 6, 3850)], item('oat'), oatStock, 48), {
  kind: 'checked',
  billed: 6,
  arrived: 4,
  more: true,
});
assert.deepEqual(deliveryOf([line('oat', 6, 3850)], item('oat'), oatStock, 72), {
  kind: 'checked',
  billed: 6,
  arrived: 6,
  more: false,
});
assert.deepEqual(
  deliveryOf([line('oat', 6, 3850)], item('oat'), oatStock, 80),
  { kind: 'checked', billed: 6, arrived: 6.667, more: false },
  'more arrived than billed is not flagged',
);
assert.deepEqual(
  deliveryOf(
    [line('oat', 2, 3850), line('oat', 24, 320, { unit: 'each' })],
    item('oat'),
    oatStock,
    36,
  ),
  { kind: 'checked', billed: 4, arrived: 3, more: true },
  'lines in cases and in each are added, shown in the first line’s unit',
);
assert.deepEqual(
  deliveryOf([line('milk', 3, 2400)], milk, milkStock, 12 * gallon),
  { kind: 'checked', billed: 3, arrived: 3, more: false },
  'gallons recorded, cases billed',
);
assert.deepEqual(
  deliveryOf([line('milk', 12, 600, { unit: 'gal' })], milk, milkStock, 11 * gallon),
  { kind: 'checked', billed: 12, arrived: 11, more: true },
);
assert.deepEqual(
  deliveryOf([line('milk', 12, 600, { unit: 'gal' })], milk, milkStock, 12 * gallon - 1000),
  { kind: 'checked', billed: 12, arrived: 12, more: false },
  'a conversion off by a hair is not flagged',
);
assert.deepEqual(deliveryOf([line('oat', 2, 3850, { unit: 'gal' })], item('oat'), oatStock), {
  kind: 'unit',
});
assert.deepEqual(
  deliveryOf([line('oat', 1.5, 320, { unit: 'each' })], item('oat'), oatStock),
  { kind: 'unit' },
  'half an item is not a count',
);
assert.deepEqual(
  deliveryOf([line('a', 2, 3850)], item('a'), { ...oatStock, purchaseMinor: null }),
  { kind: 'unit' },
  'without what a case holds, cases can’t be compared',
);

// The summary: price changes to offer, prices up, products billed for more.
const summary = compare(
  [
    line('milk', 4, 2600),
    line('oat', 2, 3850),
    line('cups', 1, 7000),
    line(null, 1, 500, { description: 'Delivery fee', notStock: true, unit: '' }),
    line(null, 1, 900, { description: 'Mystery item' }),
    line('gone', 1, 900, { productRemoved: true }),
  ],
  [milk, item('oat', { price: 3850 }), item('cups', { price: 7400 }), item('gone')],
  { milk: milkStock, oat: oatStock },
  { milk: 12 * gallon, oat: 24 },
);
assert.deepEqual(
  summary.products.map((p) => p.productId),
  ['milk', 'oat', 'cups'],
  'fees, different items and removed products are not compared',
);
assert.deepEqual(summary.priceChanges, [
  { productId: 'milk', productName: 'milk', unit: 'case', from: 2400, to: 2600 },
  { productId: 'cups', productName: 'cups', unit: 'case', from: 7400, to: 7000 },
]);
assert.equal(summary.pricesUp, 1);
assert.equal(summary.billedMore, 1, 'milk: 3 of 4 cases arrived');

// Days in the café's time zone.
assert.equal(m.dayIn('2026-12-10T03:00:00.000Z', 'UTC'), '2026-12-10');
assert.equal(m.dayIn('2026-12-10T03:00:00.000Z', 'America/New_York'), '2026-12-09');
assert.equal(m.dayIn('2026-12-09T23:30:00.000Z', 'Australia/Sydney'), '2026-12-10');
assert.equal(m.knownZone('America/New_York'), 'America/New_York');
for (const zone of ['Not/AZone', '../etc', '', null, 'x'.repeat(70)])
  assert.equal(m.knownZone(zone), 'UTC', String(zone));

// --- With the database: products, their stock set-up, and deliveries recorded for real.
const product = (owner, id, name, extra = {}) =>
  sql.prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)').run(
    owner,
    id,
    JSON.stringify({
      id,
      name,
      supplier: 'Northline Dairy',
      sku: '',
      pack: '',
      unit: 'case',
      price: 2400,
      category: 'Dairy',
      url: '',
      sample: false,
      ...extra,
    }),
  );
product('a', 'p-milk', 'Whole milk', { pack: '4 × 1 gallon' });
product('a', 'p-oat', 'Oat milk', { pack: '12 × 32 fl oz', price: 3850 });
product('a', 'p-cups', '12 oz cups', { pack: '1,000 cups', price: 7400 });
product('b', 'p-milk', 'Café b milk');

const day = (offset) => {
  const at = new Date();
  at.setUTCDate(at.getUTCDate() + offset);
  return at.toISOString().slice(0, 10);
};
const deliveredOn = day(-3),
  nextDay = day(-2);
const stock = new m.D1InventoryManagementService(db);
await stock.configure({
  companyId: 'a',
  actor: 'u-owner',
  productId: 'p-milk',
  operationId: crypto.randomUUID(),
  stockUnit: { kind: 'curated', id: 'gallon_us' },
  purchaseUnitLabel: 'case',
  purchaseAmount: '4',
  openingAmount: '2',
  effectiveAt: `${day(-9)}T12:00:00.000Z`,
});
await stock.configure({
  companyId: 'a',
  actor: 'u-owner',
  productId: 'p-oat',
  operationId: crypto.randomUUID(),
  stockUnit: { kind: 'curated', id: 'each' },
  purchaseUnitLabel: 'case',
  purchaseAmount: '12',
  openingAmount: '6',
  effectiveAt: `${day(-9)}T12:00:00.000Z`,
});
const version = (id) =>
  sql
    .prepare("SELECT version FROM inventory_balances_exact WHERE company_id='a' AND product_id=?")
    .get(id).version;
const receive = (productId, amount, unitId, effectiveAt) =>
  stock.recordMovement({
    companyId: 'a',
    productId,
    operationId: crypto.randomUUID(),
    expectedVersion: version(productId),
    actor: 'u-cafe',
    action: 'receive',
    amount,
    unitId,
    effectiveAt,
    note: '',
  });
// Milk: 4 gallons the evening before (New York), 8 that afternoon, 8 that evening (New York).
await receive('p-milk', '4', 'gallon_us', `${deliveredOn}T02:00:00.000Z`);
await receive('p-milk', '8', 'gallon_us', `${deliveredOn}T15:00:00.000Z`);
await receive('p-milk', '8', 'gallon_us', `${nextDay}T03:00:00.000Z`);
// Oat milk: two cases that afternoon, as 24 single cartons.
await receive('p-oat', '24', 'each', `${deliveredOn}T16:00:00.000Z`);

const added = await call(
  'POST',
  {
    companyId: 'a',
    action: 'add',
    operationId: crypto.randomUUID(),
    supplier: 'Northline Dairy',
    deliveredOn,
    files: [{ mediaType: 'image/jpeg', data: Buffer.from(h.jpeg(3000)).toString('base64') }],
  },
  staff,
);
assert.equal(added.status, 200, added.text);
const invoiceId = added.json.invoice.id;
const post = (user, body) => call('POST', { companyId: 'a', invoiceId, ...body }, user);
const op = () => crypto.randomUUID();
const detail = (user, zone = 'UTC', id = invoiceId, company = 'a') =>
  call(
    'GET',
    { companyId: company },
    user,
    `&view=detail&invoiceId=${id}&timeZone=${encodeURIComponent(zone)}`,
  );
const saved = await post(manager, {
  action: 'lines',
  operationId: op(),
  baseVersion: 0,
  readingId: null,
  invoiceTotal: 25600,
  timeZone: 'UTC',
  lines: [
    line('p-milk', 4, 2600, { description: 'Whole milk 4x1 gal' }),
    line('p-oat', 2, 3850, { description: 'Oat milk barista' }),
    line('p-cups', 1, 7000, { description: '12oz hot cups 1000' }),
    line(null, 1, 500, { description: 'Delivery fee', unit: null, notStock: true }),
  ],
});
assert.equal(saved.status, 200, saved.text);
assert.equal(saved.json.comparison.billedMore, 1, 'a save sends back the comparison');

// Staff see the lines, never the comparison (it holds the café's prices).
const staffView = await detail(staff);
assert.equal(staffView.status, 200, staffView.text);
assert.equal('comparison' in staffView.json, false);
assert.equal(staffView.json.lines.lines.length, 4);

// UTC: that day's milk is 4 + 8 gallons, 3 of the 4 cases billed.
let view = await detail(manager);
const byId = (comparison) => Object.fromEntries(comparison.products.map((p) => [p.productId, p]));
let checks = byId(view.json.comparison);
assert.deepEqual(checks['p-milk'], {
  productId: 'p-milk',
  productName: 'Whole milk',
  unit: 'case',
  price: { kind: 'up', from: 2400, to: 2600 },
  delivery: { kind: 'checked', billed: 4, arrived: 3, more: true },
});
assert.deepEqual(checks['p-oat'].price, { kind: 'same', from: 3850, to: 3850 });
assert.deepEqual(checks['p-oat'].delivery, { kind: 'checked', billed: 2, arrived: 2, more: false });
assert.deepEqual(checks['p-cups'].delivery, { kind: 'not_counted' }, 'cups aren’t counted');
assert.deepEqual(checks['p-cups'].price, { kind: 'down', from: 7400, to: 7000 });
assert.deepEqual(
  view.json.comparison.priceChanges.map((c) => [c.productId, c.from, c.to]),
  [
    ['p-milk', 2400, 2600],
    ['p-cups', 7400, 7000],
  ],
);
// New York: that day's milk is 8 + 8 gallons, all 4 cases.
view = await detail(owner, 'America/New_York');
assert.deepEqual(byId(view.json.comparison)['p-milk'].delivery, {
  kind: 'checked',
  billed: 4,
  arrived: 4,
  more: false,
});
assert.equal(view.json.comparison.billedMore, 0);
assert.equal((await detail(manager, 'Mars/Olympus')).json.comparison.billedMore, 1, 'unknown: UTC');

// --- Confirming.
const milkPrice = () =>
  JSON.parse(sql.prepare("SELECT data FROM products WHERE owner='a' AND id='p-milk'").get().data);
const cupsPrice = () =>
  JSON.parse(sql.prepare("SELECT data FROM products WHERE owner='a' AND id='p-cups'").get().data)
    .price;
const history = () =>
  sql
    .prepare('SELECT * FROM supplier_invoice_price_changes ORDER BY rowid')
    .all()
    .map((row) => ({ ...row }));
const confirm = (user, extra) =>
  post(user, {
    action: 'confirm',
    operationId: op(),
    lineVersion: 1,
    anyway: false,
    prices: [],
    timeZone: 'UTC',
    ...extra,
  });
const milkChange = { productId: 'p-milk', from: 2400, to: 2600 };

assert.equal((await confirm(staff, { prices: [milkChange] })).status, 403, 'Staff can’t confirm');
let result = await confirm(manager, { prices: [milkChange] });
assert.equal(result.status, 409);
assert.equal(result.json.code, 'billed_more', 'billed for more than arrived: asks first');
for (const prices of [
  [{ ...milkChange, to: 2700 }],
  [{ productId: 'p-oat', from: 3850, to: 3900 }],
  [{ productId: 'p-b', from: 2400, to: 2600 }],
  [{ ...milkChange, from: 2300 }],
]) {
  result = await confirm(manager, { prices, anyway: true });
  assert.equal(result.json.code, 'prices_changed', JSON.stringify(prices));
}
result = await confirm(manager, { prices: [milkChange, milkChange], anyway: true });
assert.equal(result.status, 400, 'a product ticked twice');
// The price was edited on the Products page since it was shown.
sql
  .prepare("UPDATE products SET data=json_set(data,'$.price',2450) WHERE owner='a' AND id='p-milk'")
  .run();
result = await confirm(manager, {
  prices: [milkChange],
  timeZone: 'America/New_York',
});
assert.equal(result.json.code, 'prices_changed');
sql
  .prepare("UPDATE products SET data=json_set(data,'$.price',2400) WHERE owner='a' AND id='p-milk'")
  .run();
// ...or in the moment between the check and the save: the database refuses, nothing is kept.
const batch = db.batch;
db.batch = async (statements) => {
  sql
    .prepare(
      "UPDATE products SET data=json_set(data,'$.price',2500) WHERE owner='a' AND id='p-milk'",
    )
    .run();
  db.batch = batch;
  return batch(statements);
};
result = await confirm(manager, { prices: [milkChange], timeZone: 'America/New_York' });
assert.equal(result.json.code, 'prices_changed', result.text);
assert.equal(milkPrice().price, 2500, 'the newer price stays');
assert.equal(history().length, 0);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM supplier_invoice_confirmations').get().n, 0);
assert.equal((await detail(manager)).json.invoice.status, 'unconfirmed');
sql
  .prepare(
    "UPDATE products SET data=json_set(data,'$.price',2400,'$.priceKnown',json('false')) WHERE owner='a' AND id='p-milk'",
  )
  .run();
view = await detail(manager, 'America/New_York');
assert.deepEqual(
  view.json.comparison.priceChanges[0],
  { productId: 'p-milk', productName: 'Whole milk', unit: 'case', from: null, to: 2600 },
  'a price marked unknown is offered as new',
);
sql
  .prepare(
    "UPDATE products SET data=json_set(data,'$.price',2400,'$.priceKnown',json('true')) WHERE owner='a' AND id='p-milk'",
  )
  .run();

// In New York nothing is short; the manager keeps milk ticked and unticks cups.
const confirmId = op();
const confirmBody = {
  operationId: confirmId,
  prices: [milkChange],
  timeZone: 'America/New_York',
};
result = await confirm(manager, confirmBody);
assert.equal(result.status, 200, result.text);
assert.equal(result.json.replayed, false);
assert.equal(result.json.invoice.status, 'confirmed');
assert.equal(result.json.confirmation.billedMore, 0);
assert.deepEqual(result.json.confirmation.priceChanges, [
  { productId: 'p-milk', productName: 'Whole milk', unit: 'case', from: 2400, to: 2600 },
]);
assert.equal('comparison' in result.json, false, 'confirmed: no comparison');
assert.equal(milkPrice().price, 2600, 'the ticked price is saved on the product');
assert.equal(milkPrice().priceKnown, true);
assert.equal(milkPrice().name, 'Whole milk', 'the rest of the product is unchanged');
assert.equal(milkPrice().pack, '4 × 1 gallon');
assert.equal(cupsPrice(), 7400, 'an unticked price is not changed');
let kept = history();
assert.equal(kept.length, 1);
assert.deepEqual(
  { ...kept[0], changed_at: 'x' },
  {
    company_id: 'a',
    invoice_id: invoiceId,
    product_id: 'p-milk',
    operation_id: confirmId,
    price_before: 2400,
    price_after: 2600,
    changed_by: 'u-cafe',
    changed_level: 'manager',
    changed_at: 'x',
  },
);
// A retry changes nothing twice; the same id with other prices, or a second confirm, is refused.
result = await confirm(manager, confirmBody);
assert.equal(result.status, 200, result.text);
assert.equal(result.json.replayed, true);
assert.equal(milkPrice().price, 2600);
assert.equal(history().length, 1);
result = await confirm(manager, {
  ...confirmBody,
  prices: [milkChange, { productId: 'p-cups', from: 7400, to: 7000 }],
});
assert.equal(result.status, 409);
assert.equal(cupsPrice(), 7400);
result = await confirm(owner, { prices: [], timeZone: 'America/New_York' });
assert.equal(result.status, 409, 'already confirmed');
assert.equal(history().length, 1);

// After confirming: managers see the price changes; Staff and another café don't.
view = await detail(owner);
assert.equal(view.json.confirmation.priceChanges.length, 1);
const staffAfter = await detail(staff);
assert.equal('priceChanges' in staffAfter.json.confirmation, false);
assert.equal(staffAfter.json.confirmation.billedMore, 0);
assert.equal((await detail(other, 'UTC', invoiceId, 'b')).status, 404);
assert.equal(
  JSON.parse(sql.prepare("SELECT data FROM products WHERE owner='b' AND id='p-milk'").get().data)
    .price,
  2400,
  'café b’s product of the same id is untouched',
);

// --- The database keeps price changes as made, and only lets confirming write them.
assert.throws(
  () => sql.prepare('UPDATE supplier_invoice_price_changes SET price_after=1').run(),
  /kept as made/,
);
assert.throws(
  () => sql.prepare('DELETE FROM supplier_invoice_price_changes').run(),
  /kept as made/,
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_price_changes(company_id,invoice_id,product_id,operation_id,price_before,
          price_after,changed_by,changed_level,changed_at) VALUES('a',?,'p-cups',?,7400,7000,'u','owner','now')`,
      )
      .run(invoiceId, confirmId),
  /only while confirming/,
  'not after the invoice is confirmed',
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_confirmations(company_id,invoice_id,line_version,operation_id,adds_up,
          confirmed_by,confirmed_level,confirmed_at) VALUES('a','x',1,'y',1,'u','owner','now')`,
      )
      .run(),
  /delivery check/,
  'a confirmation records its delivery check',
);

console.log('Supplier invoice costs passed.');
