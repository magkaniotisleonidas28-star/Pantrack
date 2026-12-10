import assert from 'node:assert/strict';
import { invoiceHarness } from './helpers/invoice-harness.mjs';

// R4e (decision 0017, 5): each café's $10 a month cap on reading invoices, with the offline fake
// reader and test readers that report a cost. Reading is on whenever a reader is set up (the owner
// chose no switch); every reading claims a reserve first and settles with its cost; a failed
// reading keeps its reserve; the database refuses a claim past the cap, even past the code. Only
// the owner sees the spending.
const h = await invoiceHarness(
  'supplier-invoice-reading',
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/invoice-reader';
export * from '../../src/lib/d1-supplier-invoices';
export * from '../../src/lib/d1-supplier-invoice-lines';
export * from '../../src/lib/d1-invoice-reading';
export { permitted, routePermission } from '../../src/lib/authorization';
export { GET, POST } from '../../src/app/api/invoices/route';
export * as readingRoute from '../../src/app/api/invoices/reading/route';`,
);
const { m, sql, db, call, count, staff, manager, owner, other } = h;
const CAP = m.INVOICE_READING_CAP_MICRO_USD;
const RESERVE = m.INVOICE_READING_RESERVE_MICRO_USD;
assert.equal(CAP, 10_000_000, '$10');
assert.ok(RESERVE > 0 && RESERVE < CAP);

const spending = async (companyId, user) => {
  globalThis.invoiceUser = user;
  const response = await m.readingRoute.GET(
    new Request(`https://app.local/api/invoices/reading?companyId=${companyId}`),
  );
  const json = await response
    .clone()
    .json()
    .catch(() => null);
  return { status: response.status, json, text: JSON.stringify(json) };
};

// --- The café's products and an invoice to read.
for (const [id, name, price] of [
  ['p-milk', 'Whole milk', 2400],
  ['p-oat', 'Oat milk', 3850],
])
  sql.prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)').run(
    'a',
    id,
    JSON.stringify({
      id,
      name,
      supplier: 'Northline Dairy',
      unit: 'case',
      price,
      priceKnown: true,
    }),
  );
const addInvoice = async () => {
  const result = await call(
    'POST',
    {
      companyId: 'a',
      action: 'add',
      operationId: crypto.randomUUID(),
      supplier: 'Northline Dairy',
      deliveredOn: '2026-12-09',
      files: [{ mediaType: 'image/jpeg', data: Buffer.from(h.jpeg(3000)).toString('base64') }],
    },
    staff,
  );
  assert.equal(result.status, 200, result.text);
  return result.json.invoice.id;
};
const invoiceId = await addInvoice();
const op = () => crypto.randomUUID();
const detail = (user, id = invoiceId) =>
  call('GET', { companyId: 'a' }, user, `&view=detail&invoiceId=${id}`);
const read = (user, operationId = op(), id = invoiceId) =>
  call('POST', { companyId: 'a', action: 'read', operationId, invoiceId: id }, user);
const claims = () =>
  sql
    .prepare(
      'SELECT reading_id,status,cost_micro_usd AS cost,provider,model,input_tokens,output_tokens FROM supplier_invoice_reading_claims ORDER BY claimed_at,rowid',
    )
    .all()
    .map((row) => ({ ...row }));

// --- The spending: the owner's only, and there's nothing to change.
assert.deepEqual(Object.keys(m.readingRoute), ['GET'], 'no switch');
assert.equal((await spending('a', null)).status, 401, 'signed out');
assert.equal((await spending('a', other)).status, 403, 'another café');
assert.equal((await spending('a', staff)).status, 403, 'Staff');
assert.equal((await spending('a', manager)).status, 403, 'managers');
assert.equal(m.permitted('manager', m.routePermission('invoice-reading', 'GET')), false);
assert.equal(m.permitted('owner', m.routePermission('invoice-reading', 'GET')), true);
let usage = await spending('a', owner);
assert.equal(usage.status, 200, usage.text);
assert.deepEqual(
  { ...usage.json, monthStart: undefined },
  {
    connected: false,
    spentMicroUsd: 0,
    capMicroUsd: CAP,
    limitReached: false,
    monthStart: undefined,
  },
  'no reader set up',
);

// No reader on the server: nothing to read with, and nothing claimed.
assert.equal((await detail(manager)).json.canRead, false);
assert.equal((await read(manager)).json.code, 'reader_unavailable');
assert.equal(count('supplier_invoice_reading_claims'), 0);
assert.equal(count('supplier_invoice_readings'), 0);

// With a reader set up, reading is on: no switch to turn.
globalThis.invoiceEnv = { ...globalThis.invoiceEnv, PANTRACK_INVOICE_READER: 'fake' };
assert.equal((await spending('a', owner)).json.connected, true);
assert.equal((await spending('b', other)).json.spentMicroUsd, 0, 'each café has its own');
let managerView;
managerView = (await detail(manager)).json;
assert.equal(managerView.canRead, true);
assert.equal(managerView.latestReading, null, 'not read yet');
const staffView = (await detail(staff)).json;
for (const key of ['canRead', 'readingLimitReached', 'latestReading'])
  assert.equal(key in staffView, false, `Staff get no ${key}`);
assert.doesNotMatch(JSON.stringify(staffView), /spent|cost|micro/i);

const readingId = op();
const reading = await read(manager, readingId);
assert.equal(reading.status, 200, reading.text);
assert.equal(reading.json.reader, 'fake');
assert.deepEqual(claims(), [
  {
    reading_id: readingId,
    status: 'read',
    cost: 0,
    provider: 'fake',
    model: 'fake',
    input_tokens: 0,
    output_tokens: 0,
  },
]);
// A retry is the same reading: not read or claimed again.
assert.equal((await read(manager, readingId)).json.replayed, true);
assert.equal(count('supplier_invoice_reading_claims'), 1);

// Opening the invoice again shows that reading instead of paying for another.
managerView = (await detail(manager)).json;
assert.equal(managerView.latestReading.readingId, readingId);
assert.deepEqual(
  managerView.latestReading.lines.map(({ productRemoved, ...line }) => {
    assert.equal(productRemoved, false, 'removed products are marked');
    return line;
  }),
  reading.json.lines,
);
assert.equal(managerView.latestReading.invoiceTotal, reading.json.invoiceTotal);

// --- The cap, with test readers that report what they cost.
const lines = (now) => {
  const clock = { now: () => new Date(now) };
  return new m.D1SupplierInvoiceLines(db, new m.D1SupplierInvoices(db, null, { clock }), {
    clock,
  });
};
let reads = 0;
const costing = (cost) => ({
  name: 'costing',
  async read(input) {
    reads++;
    const out = await m.fakeInvoiceReader.read(input);
    return {
      ...out,
      provider: 'test',
      model: 'test-model',
      inputTokens: 1200,
      outputTokens: 300,
      costMicroUsd: cost,
    };
  },
});
const actor = { userId: 'u-cafe', level: 'manager' };
const DEC = '2026-12-10T15:00:00.000Z';
const readAt = (now, reader, operationId = op(), id = invoiceId) =>
  lines(now).read({ companyId: 'a', invoiceId: id, operationId }, actor, reader);

// Spending earlier this month, recorded through the same claim (the switch is on).
const spend = async (now, cost) => {
  const id = op();
  const service = new m.D1InvoiceReading(db, { clock: { now: () => new Date(now) } });
  assert.equal(
    await service.claim({ companyId: 'a', readingId: id, invoiceId, reader: 't', actor: 'u' }),
    'claimed',
  );
  const settled = await service
    .settle('a', id, 'read', {
      provider: 't',
      model: 't',
      inputTokens: 0,
      outputTokens: 0,
      costMicroUsd: cost,
    })
    .run();
  assert.equal(settled.meta.changes, 1);
  return id;
};
// 99 earlier readings at $0.099 and one at $0.049: $9.85 used.
for (let i = 0; i < 99; i++) await spend('2026-12-02T10:00:00.000Z', 99_000);
await spend('2026-12-02T10:00:00.000Z', 49_000);
const reading9 = new m.D1InvoiceReading(db, { clock: { now: () => new Date(DEC) } });
usage = await reading9.usage('a', true);
assert.equal(usage.spentMicroUsd, 9_850_000);
assert.equal(usage.limitReached, false);
assert.equal(usage.monthStart, '2026-12-01T00:00:00.000Z');

// $9.85 + a $0.10 reserve fits; the reading costs $0.05, so $9.90 is used.
const fits = await readAt(DEC, costing(50_000));
assert.equal(fits.replayed, false);
assert.equal(reads, 1);
assert.equal((await reading9.usage('a', true)).spentMicroUsd, 9_900_000);
assert.deepEqual(
  {
    ...sql
      .prepare(
        `SELECT status,provider,model,input_tokens,output_tokens,cost_micro_usd AS cost
          FROM supplier_invoice_reading_claims WHERE reading_id=?`,
      )
      .get(fits.readingId),
  },
  {
    status: 'read',
    provider: 'test',
    model: 'test-model',
    input_tokens: 1200,
    output_tokens: 300,
    cost: 50_000,
  },
  'tokens and cost recorded with the reading',
);
// $9.90 + $0.10 = $10.00 still fits; a failed reading keeps its reserve: $10.00 used.
await assert.rejects(
  readAt(DEC, {
    name: 'broken',
    async read() {
      reads++;
      throw new Error('timeout');
    },
  }),
  (error) => error.code === 'reader_failed',
);
assert.equal(reads, 2);
assert.equal(
  sql
    .prepare(
      `SELECT COUNT(*) AS n FROM supplier_invoice_reading_claims WHERE status='failed' AND cost_micro_usd=?`,
    )
    .get(RESERVE).n,
  1,
  'a failed reading may have been billed',
);
usage = await reading9.usage('a', true);
assert.equal(usage.spentMicroUsd, CAP);
assert.equal(usage.limitReached, true);

// At the cap: refused before the reader runs; typing still works.
await assert.rejects(readAt(DEC, costing(1)), (error) => error.code === 'cap_reached');
assert.equal(reads, 2, 'the reader never ran');
const capped = await read(manager);
assert.equal(capped.status, 429);
assert.equal(capped.json.code, 'cap_reached');
assert.match(capped.json.error, /\$10/);
managerView = (await detail(manager)).json;
assert.equal(managerView.canRead, false);
assert.equal(managerView.readingLimitReached, true);
usage = await spending('a', owner);
assert.equal(usage.json.limitReached, true);
assert.equal(usage.json.spentMicroUsd, CAP);
assert.equal(
  (await spending('b', other)).json.limitReached,
  false,
  'another café’s month is its own',
);
const typed = await call(
  'POST',
  {
    companyId: 'a',
    action: 'lines',
    operationId: op(),
    invoiceId,
    baseVersion: 0,
    readingId: null,
    invoiceTotal: 2400,
    lines: [
      {
        description: 'Whole milk',
        quantity: 1,
        unit: 'case',
        unitPrice: 2400,
        lineTotal: 2400,
        productId: 'p-milk',
        notStock: false,
      },
    ],
  },
  manager,
);
assert.equal(typed.status, 200, typed.text);
assert.equal('latestReading' in typed.json, false, 'once lines are saved, no reading is offered');

// The database refuses a claim past the cap, even past this code.
const claimRow = (id, at, cost = RESERVE, invoice = invoiceId) =>
  sql
    .prepare(
      `INSERT INTO supplier_invoice_reading_claims(company_id,reading_id,invoice_id,reader,claimed_by,claimed_at,status,cost_micro_usd)
        VALUES('a',?,?,'t','u',?,'pending',?)`,
    )
    .run(id, invoice, at, cost);
assert.throws(() => claimRow(op(), DEC, 1), /month has room/);
// Next month starts again; last month's spending doesn't count.
const JAN = '2027-01-01T00:00:00.000Z';
usage = await new m.D1InvoiceReading(db, { clock: { now: () => new Date(JAN) } }).usage('a', true);
assert.equal(usage.spentMicroUsd, 0);
assert.equal(usage.limitReached, false);
const second = await addInvoice();
const january = await readAt(JAN, costing(20_000), op(), second);
assert.equal(january.replayed, false);
assert.equal(reads, 3);
// Last month's readings can still be replayed, at no cost.
assert.equal((await readAt(JAN, costing(1), fits.readingId)).replayed, true);
assert.equal(reads, 3);

// Two readings started together can't pass the cap: the claim is one statement. With $9.95
// used, the first claim fits and the second is refused.
const FEB = '2027-02-03T09:00:00.000Z';
const feb = new m.D1InvoiceReading(db, { clock: { now: () => new Date(FEB) } });
claimRow(op(), FEB, CAP - 150_000);
const together = await Promise.all(
  [op(), op()].map((readingId) =>
    feb.claim({ companyId: 'a', readingId, invoiceId: second, reader: 't', actor: 'u' }),
  ),
);
assert.deepEqual(together.sort(), ['cap_reached', 'claimed']);

const MAR0 = '2027-03-01T08:00:00.000Z';
// --- Earlier readings are kept and still shown, and a retry still answers at no cost.
assert.equal((await detail(manager, second)).json.latestReading.readingId, january.readingId);
assert.equal(
  (await readAt(FEB, costing(1), january.readingId, second)).replayed,
  true,
  'a retry of an earlier reading still answers',
);

// --- A confirmed invoice is never read again; the database agrees.
const confirmed = await call(
  'POST',
  {
    companyId: 'a',
    action: 'confirm',
    operationId: op(),
    invoiceId,
    lineVersion: 1,
    anyway: true,
    prices: [],
  },
  manager,
);
assert.equal(confirmed.status, 200, confirmed.text);
const beforeConfirmed = reads;
await assert.rejects(readAt(MAR0, costing(1)), (error) => error.code === 'conflict');
assert.equal(reads, beforeConfirmed);
assert.throws(() => claimRow(op(), MAR0, 0), /open invoice/);

// --- A claim with no reading (a try that stopped part-way) keeps its reserve and isn't re-read.
const stuck = op(),
  MAR = '2027-03-05T00:00:00.000Z';
claimRow(stuck, MAR, RESERVE, second);
const before = reads;
await assert.rejects(readAt(MAR, costing(1), stuck, second), (error) =>
  /didn’t finish/.test(error.message),
);
assert.equal(reads, before, 'not read again under the same id');

// --- A reader that refuses before sending anything (a file it can't read) costs nothing.
const APR = '2027-04-02T10:00:00.000Z',
  notSent = op(),
  beforeRefusal = reads;
await assert.rejects(
  readAt(
    APR,
    {
      name: 'careful',
      async read() {
        reads++;
        throw new m.ReaderNotSent('INVOICE_READER_PDF_PAGES');
      },
    },
    notSent,
    second,
  ),
  (error) => error.code === 'reader_failed' && /can’t be read automatically/.test(error.message),
);
assert.equal(reads, beforeRefusal + 1);
assert.deepEqual(
  {
    ...sql
      .prepare(
        `SELECT c.status,c.cost_micro_usd AS cost,r.outcome FROM supplier_invoice_reading_claims c
          JOIN supplier_invoice_readings r ON r.company_id=c.company_id AND r.id=c.reading_id
          WHERE c.reading_id=?`,
      )
      .get(notSent),
  },
  { status: 'failed', cost: 0, outcome: 'failed' },
);

// --- The rules on the tables.
const settled = sql
  .prepare(`SELECT reading_id FROM supplier_invoice_reading_claims WHERE status='read' LIMIT 1`)
  .get().reading_id;
assert.throws(
  () =>
    sql
      .prepare(`UPDATE supplier_invoice_reading_claims SET cost_micro_usd=0 WHERE reading_id=?`)
      .run(settled),
  /settled once/,
  'a settled cost never changes',
);
assert.throws(
  () =>
    sql
      .prepare(
        `UPDATE supplier_invoice_reading_claims SET status='pending',settled_at=NULL WHERE reading_id=?`,
      )
      .run(settled),
  /settled once/,
);
assert.throws(
  () => sql.prepare('DELETE FROM supplier_invoice_reading_claims WHERE reading_id=?').run(settled),
  /settled once/,
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_reading_claims(company_id,reading_id,invoice_id,reader,claimed_by,claimed_at,status,cost_micro_usd,settled_at)
          VALUES('a',?,?,'t','u',?,'read',0,?)`,
      )
      .run(op(), second, FEB, FEB),
  /open invoice/,
  'a claim starts pending',
);
assert.throws(
  () =>
    sql
      .prepare(
        `INSERT INTO supplier_invoice_readings(company_id,id,invoice_id,reader,requested_by,requested_at,outcome,result_json)
          VALUES('a',?,?,'t','u',?,'read','{"invoiceTotal":0,"lines":[]}')`,
      )
      .run(op(), second, FEB),
  /counted against/,
  'no reading without a claim',
);
// Another café's invoice can't be claimed under café a.
assert.throws(() => claimRow(op(), FEB, 0, 'no-such-invoice'), /open invoice|FOREIGN KEY/);

console.log(
  'Supplier invoice reading: always on, cap, spending, failures, retries and rules passed.',
);
