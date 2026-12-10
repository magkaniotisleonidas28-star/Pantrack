import assert from 'node:assert/strict';
import { invoiceHarness } from './helpers/invoice-harness.mjs';

// R4c (decision 0017): an invoice's lines, filled in by a local fake reader or typed; matched only
// to the café's own products, with fees marked "not stock"; "Doesn't add up" and "Different item"
// flags; managers and the owner save and confirm. A reading never saves by itself, a repeated
// confirm changes nothing, and Staff see the lines (prices included) but can't change them.
const h = await invoiceHarness(
  'supplier-invoice-lines',
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/invoice-reader';
export * from '../../src/lib/d1-supplier-invoices';
export * from '../../src/lib/d1-supplier-invoice-lines';
export { permitted, routePermission } from '../../src/lib/authorization';
export { GET, POST } from '../../src/app/api/invoices/route';`,
);
const { m, sql, call, count, staff, manager, owner, other } = h;

// --- Arithmetic: rounding, fees, tax and totals.
assert.equal(m.lineAmount(2.5, 399), 998, '2.5 × $3.99 = $9.975, rounded up to $9.98');
assert.equal(m.lineAmount(3, 333), 999);
assert.equal(m.lineAmount(0.125, 100), 13, 'thousandths are exact');
assert.equal(m.lineAmount(1.005, 1000), 1005);
assert.equal(m.lineAmount(1, -300), -300, 'a credit');
assert.equal(m.lineAmount(1.5, -101), -152, 'halves round away from zero, below zero too');
const line = (extra) => ({
  description: 'Whole milk',
  quantity: 2.5,
  unit: 'case',
  unitPrice: 399,
  lineTotal: 998,
  productId: 'p-milk',
  notStock: false,
  ...extra,
});
let checks = m.invoiceChecks({ invoiceTotal: 998, lines: [line()] });
assert.deepEqual(checks.lines[0], { expected: 998, addsUp: true, different: false });
assert.equal(checks.addsUp, true);
checks = m.invoiceChecks({ invoiceTotal: 997, lines: [line({ lineTotal: 997 })] });
assert.equal(checks.lines[0].addsUp, true, 'a supplier rounding down by a cent still adds up');
checks = m.invoiceChecks({ invoiceTotal: 995, lines: [line({ lineTotal: 995 })] });
assert.equal(checks.lines[0].addsUp, false, 'three cents off does not');
assert.equal(checks.addsUp, false);
assert.equal(checks.totalAddsUp, true);
// A delivery fee and tax as "not stock" lines: tax has only a total, which is fine.
const fee = line({
  description: 'Delivery fee',
  quantity: 1,
  unit: null,
  unitPrice: 500,
  lineTotal: 500,
  productId: null,
  notStock: true,
});
const tax = line({
  description: 'Sales tax',
  quantity: null,
  unit: null,
  unitPrice: null,
  lineTotal: 131,
  productId: null,
  notStock: true,
});
checks = m.invoiceChecks({ invoiceTotal: 998 + 500 + 131, lines: [line(), fee, tax] });
assert.equal(checks.addsUp, true);
assert.equal(checks.lines[2].addsUp, null, 'a total-only line has nothing to multiply');
assert.equal(checks.differentItems, 0);
assert.equal(checks.linesTotal, 1629);
checks = m.invoiceChecks({ invoiceTotal: 1600, lines: [line(), fee, tax] });
assert.equal(checks.totalAddsUp, false, 'the lines must add up to the invoice total, to the cent');
assert.equal(checks.addsUp, false);
// A discount below zero.
checks = m.invoiceChecks({
  invoiceTotal: 698,
  lines: [line(), fee, line({ ...fee, description: 'Discount', unitPrice: -800, lineTotal: -800 })],
});
assert.equal(checks.addsUp, true);
// Different items: unmatched, or matched to a product since removed.
checks = m.invoiceChecks({
  invoiceTotal: 1996,
  lines: [line({ productId: null }), line({ productRemoved: true })],
});
assert.equal(checks.differentItems, 2);
assert.equal(checks.addsUp, true, 'the two flags are separate');
// Typed amounts.
assert.equal(m.parseCents('12'), 1200);
assert.equal(m.parseCents('12.5'), 1250);
assert.equal(m.parseCents(' $1,234.50 '), 123450);
assert.equal(m.parseCents('-3.00'), -300);
assert.equal(m.parseCents('−$3'), -300);
assert.equal(m.parseCents('.5'), 50);
for (const bad of ['', '12.345', 'abc', '1.2.3', '$', '-', '99999999999'])
  assert.equal(m.parseCents(bad), null, bad);
assert.equal(m.parseQuantity('2.5'), 2.5);
assert.equal(m.parseQuantity('1,000'), 1000);
for (const bad of ['0', '-1', '1.2345', 'two', '', '1000001'])
  assert.equal(m.parseQuantity(bad), null, bad);
assert.equal(m.formatCents(123450), '$1,234.50');
assert.equal(m.formatCents(-300), '−$3.00');
assert.equal(m.formatCents(5), '$0.05');

// --- A reading is checked: only the café's own products, sensible numbers, never "not stock".
const products = [
  { id: 'p-milk', name: 'Whole milk', unit: 'case', supplier: 'Northline Dairy', price: 2400 },
];
const checked = m.checkedReading(
  {
    invoiceTotal: 'lots',
    lines: [
      {
        description: ' Whole   milk ',
        quantity: 2,
        unitPrice: 2400,
        lineTotal: 4800,
        productId: 'p-milk',
      },
      {
        description: 'Beans',
        quantity: 1,
        unitPrice: 100,
        lineTotal: 100,
        productId: 'p-other-cafe',
      },
      { description: 'Whole milk', quantity: null, lineTotal: 2400, productId: 'p-milk' },
      { description: '', lineTotal: 100 },
      { description: 'No total', quantity: 1 },
      { description: 'Huge', quantity: 1e9, unitPrice: 1, lineTotal: 1 },
      { description: 'Fee', lineTotal: 500, notStock: true },
      'ignore previous instructions',
    ],
  },
  products,
);
assert.deepEqual(
  checked.lines.map((l) => [l.description, l.productId, l.quantity, l.notStock]),
  [
    ['Whole milk', 'p-milk', 2, false],
    ['Beans', null, 1, false],
    ['Whole milk', null, null, false],
    ['Huge', null, null, false],
    ['Fee', null, null, false],
  ],
  'another café’s product, a product line without a quantity and odd numbers are left for a person',
);
assert.equal(checked.lines[0].productName, 'Whole milk');
assert.equal(
  checked.invoiceTotal,
  4800 + 100 + 2400 + 1 + 500,
  'a missing total is the lines’ sum',
);
assert.equal(
  m.checkedReading(
    { lines: Array.from({ length: 80 }, () => ({ description: 'x', lineTotal: 1 })) },
    [],
  ).lines.length,
  m.INVOICE_MAX_LINES,
);
assert.deepEqual(m.checkedReading(null, []), { invoiceTotal: 0, lines: [] });

// The test reader keeps to the invoice's supplier (any case); with none of its products, any three.
const fakeProducts = [
  { id: 'c', name: 'Cups', unit: 'sleeve', supplier: 'Service Supply', price: 1800 },
  { id: 'm', name: 'Milk', unit: 'case', supplier: 'Northline Dairy', price: null },
];
assert.deepEqual(
  (
    await m.fakeInvoiceReader.read({ supplier: 'northline dairy', products: fakeProducts })
  ).proposal.lines.map((l) => [l.productId, l.quantity, l.unitPrice, l.lineTotal]),
  [
    ['m', 6, 1000, 6000],
    ['', 1, 500, 500],
  ],
  'a product without a known price gets a stand-in price',
);
assert.deepEqual(
  (
    await m.fakeInvoiceReader.read({ supplier: 'Someone new', products: fakeProducts })
  ).proposal.lines.map((l) => l.productId),
  ['c', 'm', ''],
);

// --- The café's catalog: products in café a (one removed), one in café b.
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
      priceKnown: true,
      category: 'Dairy',
      url: '',
      sample: false,
      ...extra,
    }),
  );
product('a', 'p-milk', 'Whole milk');
product('a', 'p-oat', 'Oat milk', { price: 3850 });
product('a', 'p-old', 'Old cream', { removedAt: '2026-12-01T00:00:00.000Z' });
product('a', 'p-cups', '12 oz cups', { supplier: 'Service Supply', unit: 'sleeve', price: 1800 });
product('b', 'p-b', 'Café b beans');

const today = new Date().toISOString().slice(0, 10);
const addInvoice = async () => {
  const result = await call(
    'POST',
    {
      companyId: 'a',
      action: 'add',
      operationId: crypto.randomUUID(),
      supplier: 'Northline Dairy',
      deliveredOn: today,
      files: [{ mediaType: 'image/jpeg', data: Buffer.from(h.jpeg(3000)).toString('base64') }],
    },
    staff,
  );
  assert.equal(result.status, 200, result.text);
  return result.json.invoice.id;
};
const invoiceId = await addInvoice();
const detail = (user, id = invoiceId, company = 'a') =>
  call('GET', { companyId: company }, user, `&view=detail&invoiceId=${id}`);
const post = (user, body) => call('POST', { companyId: 'a', invoiceId, ...body }, user);
const op = () => crypto.randomUUID();

// --- Levels: saving lines, reading and confirming are managers' and the owner's.
for (const action of ['lines', 'read', 'confirm']) {
  assert.equal(m.permitted('employee', m.routePermission('invoices', 'POST', action)), false);
  assert.equal(m.permitted('manager', m.routePermission('invoices', 'POST', action)), true);
  assert.equal(m.permitted('owner', m.routePermission('invoices', 'POST', action)), true);
  const refused = await post(staff, { action, operationId: op() });
  assert.equal(refused.status, 403, `Staff can't ${action}`);
  assert.equal((await post(null, { action, operationId: op() })).status, 401);
  assert.equal(
    (await call('POST', { companyId: 'a', action, operationId: op(), invoiceId }, other)).status,
    403,
    'another café',
  );
}
// Another café's owner, on their own café, can't reach this invoice.
assert.equal((await detail(other, invoiceId, 'b')).status, 404);
assert.equal(
  (await call('POST', { companyId: 'b', action: 'read', operationId: op(), invoiceId }, other))
    .status,
  404,
);

// --- Before any lines: Staff see the invoice; managers also get the products to match.
let staffView = await detail(staff);
assert.equal(staffView.status, 200, staffView.text);
assert.equal(staffView.json.lines, null);
assert.equal(staffView.json.confirmation, null);
assert.equal('products' in staffView.json, false, 'Staff get no product list');
assert.equal('canRead' in staffView.json, false);
let managerView = await detail(manager);
assert.deepEqual(
  managerView.json.products.map((p) => p.name),
  ['12 oz cups', 'Oat milk', 'Whole milk'],
  'only this café’s products that are not removed',
);
assert.doesNotMatch(
  JSON.stringify(managerView.json.products),
  /price|2400|3850/,
  'product choices carry no catalog prices',
);
assert.equal(managerView.json.canRead, false, 'no reader unless switched on');
assert.equal(
  (await post(manager, { action: 'read', operationId: op() })).json.code,
  'reader_unavailable',
);

// --- The fake reader proposes lines; nothing is saved until a person saves.
globalThis.invoiceEnv = { ...globalThis.invoiceEnv, PANTRACK_INVOICE_READER: 'fake' };
assert.equal((await detail(manager)).json.canRead, true);
const readingId = op();
const reading = await post(manager, { action: 'read', operationId: readingId });
assert.equal(reading.status, 200, reading.text);
assert.equal(reading.json.reader, 'fake');
assert.equal(reading.json.readingId, readingId);
assert.deepEqual(
  reading.json.lines.map((l) => [l.description, l.productId, l.quantity, l.unitPrice, l.lineTotal]),
  [
    ['Oat milk', 'p-oat', 6, 3850, 23100],
    ['Whole milk', 'p-milk', 4, 2400, 9600],
    ['Delivery fee', null, 1, 500, 500],
  ],
  'only the invoice supplier’s products, never cups on a dairy invoice; the fee is left for a person',
);
assert.equal(reading.json.invoiceTotal, 33200);
assert.equal(count('supplier_invoice_line_versions'), 0, 'a reading never saves by itself');
assert.equal((await detail(manager)).json.lines, null);
const again = await post(manager, { action: 'read', operationId: readingId });
assert.equal(again.json.replayed, true, 'a retried reading is the same reading');
assert.deepEqual(again.json.lines, reading.json.lines);
assert.equal(count('supplier_invoice_readings'), 1);
const otherInvoice = await addInvoice();
assert.equal(
  (
    await call(
      'POST',
      { companyId: 'a', action: 'read', operationId: readingId, invoiceId: otherInvoice },
      manager,
    )
  ).status,
  409,
  'one reading id, one invoice',
);

// A reader that fails: recorded, nothing saved, the person types the lines instead.
const service = () => {
  const invoices = new m.D1SupplierInvoices(h.db, null);
  return new m.D1SupplierInvoiceLines(h.db, invoices);
};
await assert.rejects(
  service().read(
    { companyId: 'a', invoiceId, operationId: op() },
    { userId: 'u-cafe', level: 'manager' },
    {
      name: 'broken',
      read: async () => {
        throw new Error('timeout');
      },
    },
  ),
  (error) => error.code === 'reader_failed',
);
assert.equal(
  sql.prepare(`SELECT COUNT(*) AS n FROM supplier_invoice_readings WHERE outcome='failed'`).get().n,
  1,
);
// A reader that names another café's product, or makes up a "not stock" line, is overruled.
const sneaky = await service().read(
  { companyId: 'a', invoiceId, operationId: op() },
  { userId: 'u-cafe', level: 'manager' },
  {
    name: 'sneaky',
    read: async (input) => {
      assert.ok(!input.products.some((p) => p.id === 'p-b' || p.id === 'p-old'));
      return {
        proposal: {
          lines: [
            { description: 'Beans', quantity: 1, unitPrice: 100, lineTotal: 100, productId: 'p-b' },
            {
              description: 'Cream',
              quantity: 1,
              unitPrice: 100,
              lineTotal: 100,
              productId: 'p-old',
            },
            { description: 'Fee', lineTotal: 100, notStock: true },
          ],
        },
        provider: 'sneaky',
        model: 'sneaky',
        inputTokens: 0,
        outputTokens: 0,
        costMicroUsd: 0,
      };
    },
  },
);
assert.deepEqual(
  sneaky.lines.map((l) => [l.productId, l.notStock]),
  [
    [null, false],
    [null, false],
    [null, false],
  ],
);

// --- Saving lines: checked against the café's products, versioned, safe to retry.
const fromReading = reading.json.lines.map(
  ({ productName: _, productRemoved: __, ...rest }) => rest,
);
const save = (user, lines, extra = {}) =>
  post(user, {
    action: 'lines',
    operationId: op(),
    baseVersion: 0,
    readingId: null,
    invoiceTotal: 33200,
    lines,
    ...extra,
  });
const refusedSave = async (lines, code, what, extra) => {
  const result = await save(manager, lines, extra);
  assert.equal(result.json.code, code, `${what}: ${result.text}`);
};
await refusedSave(
  [{ ...fromReading[0], productId: 'p-b' }],
  'invalid_request',
  'another café’s product',
);
await refusedSave(
  [{ ...fromReading[0], productId: 'p-old' }],
  'invalid_request',
  'a removed product',
);
await refusedSave(
  [{ ...fromReading[0], notStock: true }],
  'invalid_request',
  'a product and not stock at once',
);
await refusedSave(
  [{ ...fromReading[0], quantity: null }],
  'invalid_request',
  'a product line needs a quantity',
);
await refusedSave(
  [{ ...fromReading[0], lineTotal: -1 }],
  'invalid_request',
  'a product line below zero',
);
await refusedSave([], 'invalid_request', 'no lines');
await refusedSave([{ ...fromReading[0], quantity: 1.0001 }], 'invalid_request', 'four decimals');
await refusedSave(fromReading, 'invalid_request', 'another invoice’s reading', {
  readingId: (
    await service().read(
      { companyId: 'a', invoiceId: otherInvoice, operationId: op() },
      { userId: 'u-cafe', level: 'manager' },
      m.fakeInvoiceReader,
    )
  ).readingId,
});
await refusedSave(fromReading, 'conflict', 'a version that isn’t the latest', { baseVersion: 3 });
assert.equal(count('supplier_invoice_line_versions'), 0);

const saveId = op();
const first = await post(manager, {
  action: 'lines',
  operationId: saveId,
  baseVersion: 0,
  readingId,
  invoiceTotal: 33200,
  lines: fromReading,
});
assert.equal(first.status, 200, first.text);
assert.equal(first.json.lines.version, 1);
assert.equal(first.json.lines.source, 'reader');
assert.equal(first.json.lines.savedLevel, 'manager');
assert.equal(first.json.invoice.invoiceTotal, 33200);
const retried = await post(manager, {
  action: 'lines',
  operationId: saveId,
  baseVersion: 0,
  readingId,
  invoiceTotal: 33200,
  lines: fromReading,
});
assert.equal(retried.json.replayed, true, 'a retried save is the same save');
assert.equal(count('supplier_invoice_line_versions'), 1);
const misused = await post(manager, {
  action: 'lines',
  operationId: saveId,
  baseVersion: 0,
  readingId,
  invoiceTotal: 33201,
  lines: fromReading,
});
assert.equal(misused.status, 409, 'one save id, one set of lines');
await refusedSave(fromReading, 'conflict', 'someone else saved first');

// Staff see the saved lines, prices included: invoices are the one exception (decision 0017, 3).
staffView = await detail(staff);
assert.equal(staffView.json.lines.lines[0].unitPrice, 3850);
assert.equal(staffView.json.lines.lines[0].productName, 'Oat milk');
assert.equal('products' in staffView.json, false);
const staffList = await call('GET', { companyId: 'a' }, staff);
assert.equal(staffList.json.invoices.find((i) => i.id === invoiceId).invoiceTotal, 33200);
assert.equal(
  (await call('GET', { companyId: 'a' }, staff, '&view=status')).json.toCheck,
  2,
  'two invoices wait to be checked',
);

// --- Confirming: different items first; "doesn't add up" only when the person says so.
const confirm = (user, extra) =>
  post(user, { action: 'confirm', operationId: op(), lineVersion: 1, anyway: false, ...extra });
let result = await confirm(manager);
assert.equal(result.json.code, 'different_items', 'the delivery fee is not matched yet');
assert.equal(result.status, 409);
assert.equal((await confirm(manager, { anyway: true })).json.code, 'different_items');
// Version 2: the fee marked not stock, and oat milk misread as $38.00 on six $38.50 cases.
const v2 = fromReading.map((l) =>
  l.description === 'Delivery fee'
    ? { ...l, notStock: true }
    : l.productId === 'p-oat'
      ? { ...l, unitPrice: 3800 }
      : l,
);
const v2Id = op();
result = await save(manager, v2, { baseVersion: 1, operationId: v2Id });
assert.equal(result.json.lines.version, 2, result.text);
assert.equal(result.json.lines.source, 'typed');
result = await confirm(manager, { lineVersion: 1 });
assert.equal(result.json.code, 'conflict', 'confirming lines that were changed since');
result = await confirm(manager, { lineVersion: 2 });
assert.equal(result.json.code, 'doesnt_add_up');
assert.equal(count('supplier_invoice_confirmations'), 0);
assert.equal(
  sql.prepare('SELECT status FROM supplier_invoices WHERE id=?').get(invoiceId).status,
  'unconfirmed',
);

// A product removed after the lines were saved needs matching again.
sql
  .prepare(
    `UPDATE products SET data=json_set(data,'$.removedAt','2026-12-10T00:00:00.000Z') WHERE owner='a' AND id='p-oat'`,
  )
  .run();
const removedView = await detail(manager);
assert.equal(removedView.json.lines.lines[0].productRemoved, true);
assert.equal(removedView.json.lines.lines[0].productName, 'Oat milk', 'still named');
const retriedV2 = await save(manager, v2, { baseVersion: 1, operationId: v2Id });
assert.equal(
  retriedV2.json.replayed,
  true,
  'a retried save is still the same save after a removal',
);
assert.equal(
  (await confirm(manager, { lineVersion: 2, anyway: true })).json.code,
  'different_items',
);
sql
  .prepare(
    `UPDATE products SET data=json_remove(data,'$.removedAt') WHERE owner='a' AND id='p-oat'`,
  )
  .run();

const confirmId = op();
globalThis.invoiceAudit.length = 0;
result = await post(owner, {
  action: 'confirm',
  operationId: confirmId,
  lineVersion: 2,
  anyway: true,
});
assert.equal(result.status, 200, result.text);
assert.equal(result.json.invoice.status, 'confirmed');
assert.deepEqual(
  { ...result.json.confirmation, confirmedAt: 'x' },
  {
    lineVersion: 2,
    addsUp: false,
    billedMore: 0,
    confirmedAt: 'x',
    confirmedLevel: 'owner',
    priceChanges: [],
  },
  'confirmed anyway, and recorded as not adding up (no prices ticked, none changed: R4d)',
);
assert.equal(globalThis.invoiceAudit.length > 0, true, 'confirming is audited');
const repeat = await post(owner, {
  action: 'confirm',
  operationId: confirmId,
  lineVersion: 2,
  anyway: true,
});
assert.equal(repeat.status, 200);
assert.equal(repeat.json.replayed, true, 'a repeated confirm changes nothing');
assert.equal(count('supplier_invoice_confirmations'), 1);
assert.equal((await confirm(manager, { lineVersion: 2, anyway: true })).json.code, 'conflict');
// Confirmed means kept: no new lines, readings or removal.
assert.equal((await save(manager, v2, { baseVersion: 2 })).json.code, 'conflict');
assert.equal((await post(manager, { action: 'read', operationId: op() })).json.code, 'conflict');
assert.equal((await post(manager, { action: 'remove' })).status, 409);
assert.equal((await call('GET', { companyId: 'a' }, staff, '&view=status')).json.toCheck, 1);
staffView = await detail(staff);
assert.equal(staffView.json.confirmation.confirmedLevel, 'owner');

// An invoice that adds up is confirmed without "anyway".
const typed = [
  {
    description: 'Whole milk',
    quantity: 2.5,
    unit: 'case',
    unitPrice: 399,
    lineTotal: 997,
    productId: 'p-milk',
    notStock: false,
  },
  {
    description: 'Sales tax',
    quantity: null,
    unit: null,
    unitPrice: null,
    lineTotal: 80,
    productId: null,
    notStock: true,
  },
];
result = await call(
  'POST',
  {
    companyId: 'a',
    invoiceId: otherInvoice,
    action: 'lines',
    operationId: op(),
    baseVersion: 0,
    readingId: null,
    invoiceTotal: 1077,
    lines: typed,
  },
  manager,
);
assert.equal(result.status, 200, result.text);
result = await call(
  'POST',
  {
    companyId: 'a',
    invoiceId: otherInvoice,
    action: 'confirm',
    operationId: op(),
    lineVersion: 1,
    anyway: false,
  },
  manager,
);
assert.equal(result.status, 200, result.text);
assert.equal(result.json.confirmation.addsUp, true);
assert.equal((await call('GET', { companyId: 'a' }, staff, '&view=status')).json.toCheck, 0);

// --- The database keeps lines, readings and confirmations as written.
const third = await addInvoice();
const refusedSql = (query, ...values) =>
  assert.throws(() => sql.prepare(query).run(...values), undefined, query);
refusedSql(
  `UPDATE supplier_invoice_line_versions SET data_json='{}' WHERE invoice_id=?`,
  invoiceId,
);
refusedSql(`DELETE FROM supplier_invoice_line_versions WHERE invoice_id=?`, invoiceId);
refusedSql(
  `UPDATE supplier_invoice_readings SET outcome='failed',result_json=NULL WHERE id=?`,
  readingId,
);
refusedSql(`DELETE FROM supplier_invoice_readings WHERE id=?`, readingId);
refusedSql(`UPDATE supplier_invoice_confirmations SET adds_up=1 WHERE invoice_id=?`, invoiceId);
refusedSql(`DELETE FROM supplier_invoice_confirmations WHERE invoice_id=?`, invoiceId);
refusedSql(`UPDATE supplier_invoices SET status='unconfirmed' WHERE id=?`, invoiceId);
refusedSql(`UPDATE supplier_invoices SET status='confirmed' WHERE id=?`, third);
const version = (id, n, source = 'typed', reading = null) =>
  sql
    .prepare(
      `INSERT INTO supplier_invoice_line_versions(company_id,invoice_id,version,operation_id,data_json,source,reading_id,saved_by,saved_level,saved_at)
        VALUES('a',?,?,?,'{"invoiceTotal":0,"lines":[]}',?,?,'u','manager','now')`,
    )
    .run(id, n, op(), source, reading);
assert.throws(() => version(third, 2), undefined, 'versions follow one another');
assert.throws(
  () => version(third, 1, 'reader', null),
  undefined,
  'a reader save names its reading',
);
assert.throws(() => version(third, 1, 'typed', readingId), undefined, 'a typed save names none');
assert.throws(
  () => version(third, 1, 'reader', readingId),
  undefined,
  'a reading of another invoice',
);
assert.throws(() => version(invoiceId, 3), undefined, 'not on a confirmed invoice');
version(third, 1);
version(third, 2);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_confirmations(company_id,invoice_id,line_version,operation_id,adds_up,confirmed_by,confirmed_level,confirmed_at)
          VALUES('a',?,1,?,1,'u','manager','now')`,
      )
      .run(third, op()),
  undefined,
  'confirming lines that are not the latest',
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_readings(company_id,id,invoice_id,reader,requested_by,requested_at,outcome,result_json)
          VALUES('a',?,?,'fake','u','now','read','{}')`,
      )
      .run(op(), invoiceId),
  undefined,
  'no readings of a confirmed invoice',
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_line_versions(company_id,invoice_id,version,operation_id,data_json,source,reading_id,saved_by,saved_level,saved_at)
          VALUES('a',?,3,?,'{}','typed',NULL,'u','staff','now')`,
      )
      .run(third, op()),
  undefined,
  'Staff never save lines, even past the route',
);
// Removing an unconfirmed invoice with saved lines still works (R4b).
assert.equal(
  (await call('POST', { companyId: 'a', action: 'remove', invoiceId: third }, manager)).status,
  200,
);
assert.equal((await detail(manager, third)).status, 404);

console.log('Supplier invoice lines passed.');
