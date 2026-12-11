import assert from 'node:assert/strict';
import { invoiceHarness } from './helpers/invoice-harness.mjs';

// R4h (the owner's choice, 2026-12-10): a confirmed invoice offers what arrived for adding to
// stock, filled in from its lines in whole buying units; a manager or the owner checks and adds.
// Each delivery is dated on the invoice's day (noon in the café's time zone, or now when that's
// today), with its use-by date. Products recorded that day, counted since, not counted in stock,
// unclear in units or removed are never added. A retry, a second tab or a second person adds
// nothing twice. Staff, signed-out people and other cafés can't add; nor can anyone where stock
// isn't counted.
const h = await invoiceHarness(
  'supplier-invoice-stock',
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/d1-supplier-invoices';
export * from '../../src/lib/d1-supplier-invoice-lines';
export { zonedInstant } from '../../src/lib/po-draft-schedule-contract';
export { D1InventoryManagementService } from '../../src/lib/d1-inventory-management';
export { GET, POST } from '../../src/app/api/invoices/route';`,
);
const { m, sql, db, call, staff, other } = h;
const manager = { ...h.manager, email: 'manager@corner-cafe.test' };
const owner = { ...h.owner, email: 'owner@corner-cafe.test' };
const exactOn = () =>
  (globalThis.invoiceEnv = {
    ...globalThis.invoiceEnv,
    PANTRACK_EXACT_INVENTORY_PREVIEW: 'enabled',
  });
const exactOff = () => {
  const { PANTRACK_EXACT_INVENTORY_PREVIEW: _gone, ...rest } = globalThis.invoiceEnv;
  globalThis.invoiceEnv = rest;
};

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
product('a', 'p-milk', 'Whole milk', { keepsForDays: 7 });
product('a', 'p-oat', 'Oat milk');
product('a', 'p-beans', 'Espresso beans', { unit: 'bag' });
product('a', 'p-cups', '12 oz cups');
product('a', 'p-butter', 'Butter');
product('a', 'p-cream', 'Half & half');
product('a', 'p-syrup', 'Vanilla syrup');
product('a', 'p-tea', 'Chai tea');
product('b', 'p-milk', 'Café b milk');

const day = (offset) => {
  const at = new Date();
  at.setUTCDate(at.getUTCDate() + offset);
  return at.toISOString().slice(0, 10);
};
const deliveredOn = day(-3);
const stock = new m.D1InventoryManagementService(db);
const configure = (company, productId, unit, label, amount) =>
  stock.configure({
    companyId: company,
    actor: 'owner@corner-cafe.test',
    productId,
    operationId: crypto.randomUUID(),
    stockUnit: { kind: 'curated', id: unit },
    purchaseUnitLabel: label,
    purchaseAmount: amount,
    openingAmount: '1',
    effectiveAt: `${day(-9)}T12:00:00.000Z`,
  });
// Cups aren't counted in stock: no set-up.
await configure('a', 'p-milk', 'gallon_us', 'case', '4');
await configure('a', 'p-oat', 'each', 'case', '12');
await configure('a', 'p-beans', 'lb', 'bag', '5');
await configure('a', 'p-butter', 'lb', 'case', '36');
await configure('a', 'p-cream', 'each', 'case', '12');
await configure('a', 'p-syrup', 'each', 'case', '6');
await configure('a', 'p-tea', 'each', 'case', '20');
await configure('b', 'p-milk', 'gallon_us', 'case', '4');
const version = (id, company = 'a') =>
  sql
    .prepare('SELECT version FROM inventory_balances_exact WHERE company_id=? AND product_id=?')
    .get(company, id).version;
const onHand = (id, company = 'a') =>
  sql
    .prepare(
      'SELECT on_hand_minor FROM inventory_balances_exact WHERE company_id=? AND product_id=?',
    )
    .get(company, id).on_hand_minor;
/** What one buying unit holds, in stock minor units. */
const packOf = (id) =>
  BigInt(
    sql
      .prepare(
        "SELECT c.purchase_quantity_minor AS q FROM inventory_balances_exact b JOIN inventory_config_versions c ON c.company_id=b.company_id AND c.product_id=b.product_id AND c.id=b.config_id WHERE b.company_id='a' AND b.product_id=?",
      )
      .get(id).q,
  );
const events = (id, company = 'a') =>
  sql
    .prepare(
      "SELECT id,quantity_minor,effective_at,actor FROM inventory_events_exact WHERE company_id=? AND product_id=? AND action='receive' ORDER BY effective_at",
    )
    .all(company, id)
    .map((row) => ({ ...row }));
// Butter: already recorded that day. Half & half: counted since.
await stock.recordMovement({
  companyId: 'a',
  productId: 'p-butter',
  operationId: crypto.randomUUID(),
  expectedVersion: version('p-butter'),
  actor: 'manager@corner-cafe.test',
  action: 'receive',
  amount: '36',
  unitId: 'lb',
  effectiveAt: `${deliveredOn}T15:00:00.000Z`,
  note: '',
});
await stock.recordCount({
  companyId: 'a',
  productId: 'p-cream',
  operationId: crypto.randomUUID(),
  expectedVersion: version('p-cream'),
  actor: 'manager@corner-cafe.test',
  amount: '30',
  unitId: 'each',
  effectiveAt: `${day(-1)}T09:00:00.000Z`,
  note: '',
});

const op = () => crypto.randomUUID();
const line = (productId, quantity, unit, extra = {}) => ({
  description: productId ?? 'Delivery fee',
  quantity,
  unit,
  unitPrice: 1000,
  lineTotal: Math.round(quantity * 1000),
  productId,
  notStock: false,
  ...extra,
});
/** A confirmed invoice from Northline Dairy for `on`, with these lines. */
async function invoice(on, lines, company = 'a', user = manager) {
  const added = await call(
    'POST',
    {
      companyId: company,
      action: 'add',
      operationId: op(),
      supplier: 'Northline Dairy',
      deliveredOn: on,
      files: [{ mediaType: 'image/jpeg', data: Buffer.from(h.jpeg(2000)).toString('base64') }],
    },
    user,
  );
  assert.equal(added.status, 200, added.text);
  const id = added.json.invoice.id;
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const saved = await call(
    'POST',
    {
      companyId: company,
      action: 'lines',
      invoiceId: id,
      operationId: op(),
      baseVersion: 0,
      readingId: null,
      invoiceTotal: total,
      timeZone: 'UTC',
      lines,
    },
    user,
  );
  assert.equal(saved.status, 200, saved.text);
  return id;
}
const confirm = (id, company = 'a', user = manager) =>
  call(
    'POST',
    {
      companyId: company,
      action: 'confirm',
      invoiceId: id,
      operationId: op(),
      lineVersion: 1,
      anyway: true,
      prices: [],
      timeZone: 'UTC',
    },
    user,
  );
const detail = (id, user = manager, zone = 'UTC', company = 'a') =>
  call(
    'GET',
    { companyId: company },
    user,
    `&view=detail&invoiceId=${id}&timeZone=${encodeURIComponent(zone)}`,
  );
const add = (id, items, user = manager, zone = 'UTC', company = 'a') =>
  call('POST', { companyId: company, action: 'stock', invoiceId: id, items, timeZone: zone }, user);

const main = await invoice(deliveredOn, [
  line('p-milk', 2, 'case'),
  line('p-oat', 24, 'ea'),
  line('p-beans', 3, null),
  line('p-milk', 1, 'cs'),
  line('p-cups', 1, 'case'),
  line('p-butter', 1, 'case'),
  line('p-cream', 2, 'case'),
  line('p-syrup', 4, 'btl'),
  line('p-tea', 30, 'ea'),
  line(null, 1, null, { notStock: true }),
]);

// --- Nothing to add before confirming, nor where stock isn't counted.
exactOn();
assert.equal((await detail(main)).json.stock, undefined, 'not before confirming');
let result = await add(main, [{ productId: 'p-milk', packages: 3 }]);
assert.equal(result.status, 409, result.text);
assert.equal(result.json.error, 'Confirm the invoice first.');
assert.equal((await confirm(main)).status, 200);
exactOff();
assert.equal((await detail(main)).json.stock, undefined, 'stock isn’t counted here');
result = await add(main, [{ productId: 'p-milk', packages: 3 }]);
assert.equal(result.status, 404);
assert.equal(result.json.error, 'Stock isn’t counted here.');
exactOn();

// --- The offer: filled in from the lines, in whole buying units, in the order lines name them.
const offer = (await detail(main)).json.stock;
assert.deepEqual(
  offer,
  {
    deliveredOn,
    items: [
      {
        productId: 'p-milk',
        productName: 'Whole milk',
        status: 'ready',
        packages: 3,
        unitLabel: 'case',
        useBy: day(4),
      },
      {
        productId: 'p-oat',
        productName: 'Oat milk',
        status: 'ready',
        packages: 2,
        unitLabel: 'case',
        useBy: null,
      },
      {
        productId: 'p-beans',
        productName: 'Espresso beans',
        status: 'ready',
        packages: 3,
        unitLabel: 'bag',
        useBy: null,
      },
      {
        productId: 'p-butter',
        productName: 'Butter',
        status: 'recorded',
        packages: null,
        unitLabel: 'case',
        useBy: null,
      },
      {
        productId: 'p-cream',
        productName: 'Half & half',
        status: 'counted',
        packages: null,
        unitLabel: 'case',
        useBy: null,
      },
      {
        productId: 'p-syrup',
        productName: 'Vanilla syrup',
        status: 'unit',
        packages: null,
        unitLabel: 'case',
        useBy: null,
      },
      {
        productId: 'p-tea',
        productName: 'Chai tea',
        status: 'unit',
        packages: null,
        unitLabel: 'case',
        useBy: null,
      },
    ],
  },
  'cups (not counted) and the fee are left out; milk’s two lines are one; 1½ cases of tea aren’t guessed',
);
// Staff see the invoice but not the offer, and can't add.
assert.equal((await detail(main, staff)).json.stock, undefined);
assert.equal((await add(main, [{ productId: 'p-milk', packages: 3 }], staff)).status, 403, 'Staff');
assert.equal(
  (await add(main, [{ productId: 'p-milk', packages: 3 }], null)).status,
  401,
  'signed out',
);
assert.equal(
  (await add(main, [{ productId: 'p-milk', packages: 3 }], other)).status,
  403,
  'another café',
);
for (const items of [
  [],
  [{ productId: 'p-milk', packages: 0 }],
  [{ productId: 'p-milk', packages: 1.5 }],
  [{ productId: 'p-milk', packages: 10_001 }],
])
  assert.equal((await add(main, items)).status, 400, JSON.stringify(items));

// Anything not ready is refused, and then nothing at all is added.
const before = { milk: onHand('p-milk'), oat: onHand('p-oat'), butter: onHand('p-butter') };
for (const id of ['p-butter', 'p-cream', 'p-syrup', 'p-tea', 'p-cups', 'p-unknown']) {
  result = await add(main, [
    { productId: 'p-milk', packages: 3 },
    { productId: id, packages: 1 },
  ]);
  assert.equal(result.status, 409, id);
  assert.equal(result.json.error, 'Stock changed since this list loaded. Check it again.');
}
result = await add(main, [
  { productId: 'p-milk', packages: 3 },
  { productId: 'p-milk', packages: 3 },
]);
assert.equal(result.status, 409, 'a product twice');
assert.deepEqual(
  { milk: onHand('p-milk'), oat: onHand('p-oat'), butter: onHand('p-butter') },
  before,
);

// --- Adding the checked amounts: milk as filled in, oat milk changed to 1 case, beans unticked.
globalThis.invoiceAudit.length = 0;
result = await add(
  main,
  [
    { productId: 'p-milk', packages: 3 },
    { productId: 'p-oat', packages: 1 },
  ],
  owner,
);
assert.equal(result.status, 200, result.text);
const milkEvents = events('p-milk');
assert.equal(milkEvents.length, 1);
assert.equal(
  milkEvents[0].effective_at,
  `${deliveredOn}T12:00:00.000Z`,
  'noon on the invoice’s day',
);
assert.equal(milkEvents[0].actor, 'owner@corner-cafe.test');
assert.equal(BigInt(onHand('p-milk')) - BigInt(before.milk), BigInt(milkEvents[0].quantity_minor));
assert.equal(BigInt(milkEvents[0].quantity_minor), packOf('p-milk') * BigInt(3), '3 cases of milk');
assert.equal(
  BigInt(onHand('p-oat')) - BigInt(before.oat),
  packOf('p-oat'),
  '1 case of oat milk, as checked',
);
assert.deepEqual(
  {
    ...sql
      .prepare(
        "SELECT use_by,source,keeps_for_days FROM inventory_delivery_dates WHERE company_id='a' AND product_id='p-milk'",
      )
      .get(),
  },
  { use_by: day(4), source: 'calculated', keeps_for_days: 7 },
  'milk keeps 7 days from the invoice’s day',
);
assert.equal(events('p-beans').length, 0, 'unticked beans aren’t added');
assert.deepEqual(
  result.json.stock.items.map(({ productId, status, packages }) => [productId, status, packages]),
  [
    ['p-milk', 'added', 3],
    ['p-oat', 'added', 1],
    ['p-beans', 'ready', 3],
    ['p-butter', 'recorded', null],
    ['p-cream', 'counted', null],
    ['p-syrup', 'unit', null],
    ['p-tea', 'unit', null],
  ],
);
assert.ok(globalThis.invoiceAudit.length > 0, 'adding is audited');

// A retry, or the same amounts again, adds nothing twice; nor does a different amount.
const after = { milk: onHand('p-milk'), oat: onHand('p-oat') };
for (const items of [
  [
    { productId: 'p-milk', packages: 3 },
    { productId: 'p-oat', packages: 1 },
  ],
  [{ productId: 'p-milk', packages: 9 }],
]) {
  result = await add(main, items);
  assert.equal(result.status, 200, result.text);
}
assert.deepEqual({ milk: onHand('p-milk'), oat: onHand('p-oat') }, after);
assert.equal(events('p-milk').length, 1);

// Two people at once: one delivery. The second is told to check the list, which shows it added.
const [first, second] = await Promise.all([
  add(main, [{ productId: 'p-beans', packages: 3 }], manager, 'America/New_York'),
  add(main, [{ productId: 'p-beans', packages: 3 }], owner, 'America/New_York'),
]);
assert.ok([first.status, second.status].includes(200), first.text);
for (const answer of [first, second])
  if (answer.status !== 200) {
    assert.equal(answer.status, 409, answer.text);
    assert.equal(answer.json.error, 'Stock changed while adding. Check the list again.');
  }
assert.equal(
  (await detail(main, manager, 'America/New_York')).json.stock.items.find(
    (item) => item.productId === 'p-beans',
  ).status,
  'added',
);
const beans = events('p-beans');
assert.equal(beans.length, 1, 'one delivery of beans');
assert.equal(
  beans[0].effective_at,
  new Date(m.zonedInstant(deliveredOn, '12:00', 'America/New_York')).toISOString(),
  'noon in New York',
);
assert.equal(BigInt(beans[0].quantity_minor), packOf('p-beans') * BigInt(3), '3 bags');

// Stock changed under the list (a count since): refused, nothing added.
const late = await invoice(day(-2), [line('p-oat', 1, 'case'), line('p-milk', 1, 'case')]);
assert.equal((await confirm(late)).status, 200);
assert.deepEqual(
  (await detail(late)).json.stock.items.map(({ productId, status }) => [productId, status]),
  [
    ['p-oat', 'ready'],
    ['p-milk', 'ready'],
  ],
);
await stock.recordCount({
  companyId: 'a',
  productId: 'p-milk',
  operationId: op(),
  expectedVersion: version('p-milk'),
  actor: 'manager@corner-cafe.test',
  amount: '20',
  unitId: 'gallon_us',
  effectiveAt: new Date().toISOString(),
  note: '',
});
const oatBefore = onHand('p-oat');
result = await add(late, [
  { productId: 'p-oat', packages: 1 },
  { productId: 'p-milk', packages: 1 },
]);
assert.equal(result.status, 409);
assert.equal(onHand('p-oat'), oatBefore, 'nothing added when any one changed');
assert.deepEqual(
  (await detail(late)).json.stock.items.map(({ productId, status }) => [productId, status]),
  [
    ['p-oat', 'ready'],
    ['p-milk', 'counted'],
  ],
);

// --- Today's invoice is dated now; tomorrow's offers nothing until its day.
const today = await invoice(day(0), [line('p-oat', 2, 'case')]);
assert.equal((await confirm(today)).status, 200);
const started = Date.now();
result = await add(today, [{ productId: 'p-oat', packages: 2 }]);
assert.equal(result.status, 200, result.text);
const latest = events('p-oat').at(-1);
assert.ok(Math.abs(Date.parse(latest.effective_at) - started) < 60_000, 'now');
const tomorrow = await invoice(day(1), [line('p-oat', 1, 'case')]);
assert.equal((await confirm(tomorrow)).status, 200);
assert.equal((await detail(tomorrow)).json.stock, undefined, 'not before its day');
result = await add(tomorrow, [{ productId: 'p-oat', packages: 1 }]);
assert.equal(result.status, 409);
assert.equal(result.json.error, 'Add it to stock on the day it arrives.');

// --- A removed product isn't offered.
const removedLater = await invoice(day(-1), [line('p-beans', 1, 'bag'), line('p-oat', 1, 'case')]);
assert.equal((await confirm(removedLater)).status, 200);
const beansData = JSON.parse(
  sql.prepare("SELECT data FROM products WHERE owner='a' AND id='p-beans'").get().data,
);
sql
  .prepare("UPDATE products SET data=? WHERE owner='a' AND id='p-beans'")
  .run(JSON.stringify({ ...beansData, removedAt: new Date().toISOString() }));
assert.deepEqual(
  (await detail(removedLater)).json.stock.items.map(({ productId }) => productId),
  ['p-oat'],
);
result = await add(removedLater, [{ productId: 'p-beans', packages: 1 }]);
assert.equal(result.status, 409);

// --- Another café's stock is never touched; it adds only to its own.
const milkB = onHand('p-milk', 'b');
assert.equal(events('p-milk', 'b').length, 0);
const theirs = await invoice(deliveredOn, [line('p-milk', 2, 'case')], 'b', other);
assert.equal((await confirm(theirs, 'b', other)).status, 200);
assert.equal(
  (await add(theirs, [{ productId: 'p-milk', packages: 2 }], manager, 'UTC', 'b')).status,
  403,
);
assert.equal(
  (await add(main, [{ productId: 'p-milk', packages: 2 }], other, 'UTC', 'b')).status,
  404,
  'café a’s invoice from café b',
);
assert.equal(onHand('p-milk', 'b'), milkB);
result = await add(
  theirs,
  [{ productId: 'p-milk', packages: 2 }],
  { ...other, email: 'owner@b.test' },
  'UTC',
  'b',
);
assert.equal(result.status, 200, result.text);
assert.equal(events('p-milk', 'b').length, 1, 'café b’s own milk, separately from café a’s');
assert.equal(events('p-milk').length, 1);

console.log(
  'Supplier invoice stock: offer, levels, checked amounts, days, retries and other cafés passed.',
);
