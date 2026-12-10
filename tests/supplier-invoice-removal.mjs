import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { invoiceHarness } from './helpers/invoice-harness.mjs';

// R4f (decision 0017, 4): invoices are kept seven years from the invoice date, then removed by the
// 15-minute job, whole: files, lines, readings, reading costs, confirmation and the price changes
// it recorded. Product costs it changed stay. Each removal is recorded; nothing is removed before
// its kept-until day is over everywhere; another café and newer invoices are never touched; the
// database refuses any other removal. The database's own clock decides, so these dates are
// counted from the real today.
const h = await invoiceHarness(
  'supplier-invoice-removal',
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/invoice-reader';
export * from '../../src/lib/invoice-files';
export * from '../../src/lib/d1-supplier-invoices';
export * from '../../src/lib/d1-supplier-invoice-lines';
export * from '../../src/lib/invoice-removal';`,
);
const { m, sql, db, bucket, jpeg, count } = h;

const today = new Date().toISOString().slice(0, 10);
if (new Date().toISOString().slice(11, 19) >= '23:59:50')
  throw new Error('Run again after midnight UTC.');
const day = (offset) => m.shiftDays(today, offset);
/** A delivery day whose kept-until day is `target`, or null when none is (29 February). */
const deliveredFor = (target) => {
  const value = `${Number(target.slice(0, 4)) - 7}${target.slice(4)}`;
  return m.calendarDay(value) && m.keepUntil(value) === target ? value : null;
};
assert.equal(m.keepUntil('2026-12-10'), '2033-12-10', 'kept until the same day, seven years on');
assert.equal(m.keepUntil('2028-02-29'), '2035-02-28');

const ops = () => crypto.randomUUID();
const manager = { userId: 'u-cafe', level: 'manager' };
const objects = new m.R2InvoiceObjects(bucket);
const services = (on) => {
  const clock = { now: () => new Date(`${on}T12:00:00Z`) };
  const invoices = new m.D1SupplierInvoices(db, objects, { clock });
  return { invoices, lines: new m.D1SupplierInvoiceLines(db, invoices, { clock }) };
};
const toBase64 = (bytes) => Buffer.from(bytes).toString('base64');
sql.prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)').run(
  'a',
  'p-milk',
  JSON.stringify({
    id: 'p-milk',
    name: 'Whole milk',
    supplier: 'Northline Dairy',
    sku: '',
    pack: '',
    unit: 'case',
    price: 2400,
    category: 'Dairy',
    url: '',
    sample: false,
  }),
);
const milkPrice = () =>
  JSON.parse(sql.prepare("SELECT data FROM products WHERE owner='a' AND id='p-milk'").get().data)
    .price;

/** An invoice delivered on `deliveredOn`, added (and read, typed and confirmed) on that day. */
async function invoice(
  company,
  deliveredOn,
  { id = ops(), pages = 1, confirm = false, read = false, price = 2600 } = {},
) {
  const { invoices, lines } = services(deliveredOn);
  await invoices.add(
    {
      companyId: company,
      action: 'add',
      operationId: id,
      supplier: 'Northline Dairy',
      deliveredOn,
      files: Array.from({ length: pages }, () => ({
        mediaType: 'image/jpeg',
        data: toBase64(jpeg()),
      })),
    },
    manager,
  );
  if (read)
    await lines.read(
      { companyId: company, invoiceId: id, operationId: ops() },
      manager,
      m.fakeInvoiceReader,
    );
  if (confirm) {
    await lines.save(
      {
        companyId: company,
        action: 'lines',
        operationId: ops(),
        invoiceId: id,
        baseVersion: 0,
        readingId: null,
        invoiceTotal: 2 * price,
        lines: [
          {
            description: 'Whole milk',
            quantity: 2,
            unit: 'case',
            unitPrice: price,
            lineTotal: 2 * price,
            productId: 'p-milk',
            notStock: false,
          },
        ],
      },
      manager,
    );
    await lines.confirm(
      {
        companyId: company,
        action: 'confirm',
        operationId: ops(),
        invoiceId: id,
        lineVersion: 1,
        anyway: true,
        prices: [{ productId: 'p-milk', from: milkPrice(), to: price }],
        timeZone: 'UTC',
      },
      manager,
    );
  }
  return id;
}
const TABLES = [
  'supplier_invoice_price_changes',
  'supplier_invoice_confirmations',
  'supplier_invoice_line_versions',
  'supplier_invoice_readings',
  'supplier_invoice_reading_claims',
  'supplier_invoice_files',
];
/** Every row an invoice has, table by table, and its files in storage. */
const held = (company, id) => {
  const rows = Object.fromEntries(
    TABLES.map((table) => [
      table,
      sql
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE company_id=? AND invoice_id=?`)
        .get(company, id).n,
    ]),
  );
  rows.supplier_invoices = sql
    .prepare('SELECT COUNT(*) AS n FROM supplier_invoices WHERE company_id=? AND id=?')
    .get(company, id).n;
  return rows;
};
const keysOf = (company, id) =>
  sql
    .prepare('SELECT object_key FROM supplier_invoice_files WHERE company_id=? AND invoice_id=?')
    .all(company, id)
    .map((row) => row.object_key);
const stored = (keys) => keys.filter((key) => bucket.objects.has(key)).length;
const removals = () =>
  sql
    .prepare('SELECT * FROM supplier_invoice_removals ORDER BY company_id,invoice_id')
    .all()
    .map((row) => ({ ...row }));
const run = (options) => m.removeKeptInvoices(db, objects, options);

// --- Café "a": a confirmed and read invoice past its date, a plain one older still, one whose
// kept-until day was yesterday or is today (kept: not over everywhere yet), and a new one.
// Café "b": a new invoice with the very same id as "a"'s old one.
const old = await invoice('a', deliveredFor(day(-2)), { pages: 2, confirm: true, read: true });
const older = await invoice('a', deliveredFor(day(-400)) ?? deliveredFor(day(-401)));
const keptDays = [day(-1), day(0)].filter(deliveredFor);
assert.ok(keptDays.length, 'a kept-until day to test the edge with');
const edge = [];
for (const target of keptDays)
  edge.push(await invoice('a', deliveredFor(target), { confirm: false }));
const recent = await invoice('a', today, { read: true });
const theirs = await invoice('b', today, { id: old });

const before = held('a', old);
assert.deepEqual(
  before,
  {
    supplier_invoice_price_changes: 1,
    supplier_invoice_confirmations: 1,
    supplier_invoice_line_versions: 1,
    supplier_invoice_readings: 1,
    supplier_invoice_reading_claims: 1,
    supplier_invoice_files: 2,
    supplier_invoices: 1,
  },
  'the old invoice has something in every table',
);
assert.equal(milkPrice(), 2600, 'confirming it changed the milk price');
const oldKeys = keysOf('a', old);
const theirKeys = keysOf('b', theirs);
const keptKeys = [...edge, recent].flatMap((id) => keysOf('a', id));
assert.equal(stored(oldKeys), 2);
const otherCompanyRows = held('b', theirs);

// --- The job removes both invoices past their date, whole, and records each.
const ranAt = new Date();
let result = await run({ now: () => ranAt });
assert.deepEqual(result, { skipped: null, removed: 2, filesCleared: 0, failed: 0 });
const zero = Object.fromEntries(Object.keys(before).map((table) => [table, 0]));
assert.deepEqual(held('a', old), zero, 'nothing of the old invoice is left');
assert.deepEqual(held('a', older), zero);
assert.equal(stored(oldKeys), 0, 'its files are deleted from private storage');
assert.equal(milkPrice(), 2600, 'the cost it changed stays with the product');
assert.deepEqual(
  removals().map(({ company_id, invoice_id, delivered_on, keep_until, removed_at }) => [
    company_id,
    invoice_id,
    delivered_on,
    keep_until,
    removed_at,
  ]),
  [
    ['a', old, deliveredFor(day(-2)), day(-2), ranAt.toISOString()],
    [
      'a',
      older,
      ...(deliveredFor(day(-400))
        ? [deliveredFor(day(-400)), day(-400)]
        : [deliveredFor(day(-401)), day(-401)]),
      ranAt.toISOString(),
    ],
  ].sort((x, y) => x[1].localeCompare(y[1])),
  'each removal recorded with only its ids and dates',
);
assert.deepEqual(
  sql
    .prepare('PRAGMA table_info(supplier_invoice_removals)')
    .all()
    .map((c) => c.name),
  ['company_id', 'invoice_id', 'delivered_on', 'keep_until', 'removed_at'],
);
for (const id of [...edge, recent])
  assert.equal(held('a', id).supplier_invoices, 1, 'not past its date: kept');
assert.equal(stored(keptKeys), keptKeys.length, 'their files are kept');
assert.deepEqual(
  held('b', theirs),
  otherCompanyRows,
  'another café’s invoice with the same id is kept',
);
assert.equal(stored(theirKeys), theirKeys.length);

// Running again finds nothing; the records stay as they are.
assert.deepEqual(await run(), { skipped: null, removed: 0, filesCleared: 0, failed: 0 });
assert.equal(removals().length, 2);

// --- Storage down: the invoice and its rows stay for the next run, which removes it.
const stuck = await invoice('a', deliveredFor(day(-3)) ?? deliveredFor(day(-4)));
const realDelete = bucket.delete;
bucket.delete = async () => {
  throw new Error('storage down');
};
assert.deepEqual(await run(), { skipped: null, removed: 0, filesCleared: 0, failed: 1 });
assert.equal(held('a', stuck).supplier_invoices, 1, 'kept until its files can go');
assert.equal(stored(keysOf('a', stuck)), 1);
bucket.delete = realDelete;
assert.deepEqual(await run(), { skipped: null, removed: 1, filesCleared: 0, failed: 0 });
assert.equal(held('a', stuck).supplier_invoices, 0);

// A run takes at most its batch, oldest first; the next run takes the rest.
const first = await invoice('a', deliveredFor(day(-30)) ?? deliveredFor(day(-31)));
const second = await invoice('a', deliveredFor(day(-20)) ?? deliveredFor(day(-21)));
assert.deepEqual(await run({ batch: 1 }), {
  skipped: null,
  removed: 1,
  filesCleared: 0,
  failed: 0,
});
assert.equal(held('a', first).supplier_invoices, 0, 'the oldest first');
assert.equal(held('a', second).supplier_invoices, 1);
assert.equal((await run({ batch: 1 })).removed, 1);

// --- An invoice removed by mistake whose files a failed try left behind: the job deletes them.
const mistake = await invoice('a', today);
const mistakeKeys = keysOf('a', mistake);
bucket.delete = async () => {
  throw new Error('storage down');
};
assert.deepEqual(await services(today).invoices.remove('a', mistake, manager), {
  removed: true,
  filesCleared: false,
});
bucket.delete = realDelete;
assert.equal(stored(mistakeKeys), 1);
assert.deepEqual(await run(), { skipped: null, removed: 0, filesCleared: 1, failed: 0 });
assert.equal(stored(mistakeKeys), 0);
assert.ok(
  sql
    .prepare("SELECT files_removed_at FROM supplier_invoices WHERE company_id='a' AND id=?")
    .get(mistake).files_removed_at,
);
assert.equal(held('a', mistake).supplier_invoices, 1, 'its record stays until its own seven years');
assert.deepEqual(await run(), { skipped: null, removed: 0, filesCleared: 0, failed: 0 });

// --- The database refuses every other removal, even past the code.
const refuses = (statement, args, pattern, message) =>
  assert.throws(() => sql.prepare(statement).run(...args), pattern, message);
const [keptId] = edge;
refuses(
  "DELETE FROM supplier_invoices WHERE company_id='a' AND id=?",
  [recent],
  /kept as added/,
  'a new invoice',
);
refuses(
  "DELETE FROM supplier_invoice_files WHERE company_id='a' AND invoice_id=?",
  [keptId],
  /kept as added/,
  'its pages',
);
refuses(
  "DELETE FROM supplier_invoice_readings WHERE company_id='a' AND invoice_id=?",
  [recent],
  /kept as read/,
);
refuses(
  "DELETE FROM supplier_invoice_reading_claims WHERE company_id='a' AND invoice_id=?",
  [recent],
  /settled once/,
);
refuses(
  "INSERT INTO supplier_invoice_removals SELECT company_id,id,delivered_on,keep_until,'x' FROM supplier_invoices WHERE company_id='a' AND id=?",
  [keptId],
  /only after its kept-until date/,
  'a record for an invoice whose kept-until day isn’t over everywhere',
);
refuses(
  "INSERT INTO supplier_invoice_removals VALUES('a',?,'2019-01-01','2026-01-01','x')",
  [ops()],
  /only after its kept-until date/,
  'a record for no invoice',
);
refuses("UPDATE supplier_invoice_removals SET removed_at='x'", [], /kept as recorded/);
refuses('DELETE FROM supplier_invoice_removals', [], /kept as recorded/);
// Even with a record made some other way, an invoice stays until its kept-until day is over.
const recordRule = sql
  .prepare("SELECT sql FROM sqlite_master WHERE name='supplier_invoice_removals_added'")
  .get().sql;
sql.exec('DROP TRIGGER supplier_invoice_removals_added');
sql
  .prepare(
    "INSERT INTO supplier_invoice_removals SELECT company_id,id,delivered_on,keep_until,'wrong' FROM supplier_invoices WHERE company_id='a' AND id=?",
  )
  .run(keptId);
sql.exec(recordRule);
sql.prepare("DELETE FROM supplier_invoice_files WHERE company_id='a' AND invoice_id=?").run(keptId);
refuses(
  "DELETE FROM supplier_invoices WHERE company_id='a' AND id=?",
  [keptId],
  /kept as added/,
  'not before its day is over',
);
// Past its date but unrecorded, or recorded with its pages still there: refused.
const unrecorded = await invoice('a', deliveredFor(day(-5)) ?? deliveredFor(day(-6)), {
  confirm: true,
  price: 2700,
});
refuses(
  "DELETE FROM supplier_invoice_price_changes WHERE company_id='a' AND invoice_id=?",
  [unrecorded],
  /kept as made/,
);
refuses(
  "DELETE FROM supplier_invoice_confirmations WHERE company_id='a' AND invoice_id=?",
  [unrecorded],
  /kept as made/,
);
refuses(
  "DELETE FROM supplier_invoice_line_versions WHERE company_id='a' AND invoice_id=?",
  [unrecorded],
  /kept as saved/,
);
refuses(
  "DELETE FROM supplier_invoices WHERE company_id='a' AND id=?",
  [unrecorded],
  /kept as added|FOREIGN KEY/,
);
sql
  .prepare(
    "INSERT INTO supplier_invoice_removals SELECT company_id,id,delivered_on,keep_until,'early' FROM supplier_invoices WHERE company_id='a' AND id=?",
  )
  .run(unrecorded);
// The rule itself, not only the table links (which a session can defer).
sql.exec('PRAGMA foreign_keys=OFF');
refuses(
  "DELETE FROM supplier_invoices WHERE company_id='a' AND id=?",
  [unrecorded],
  /kept as added/,
  'its pages and lines first',
);
// Each kind of row on its own still holds the invoice back: recorded invoices with everything
// else deleted.
const leftOnly = [];
for (const [index, table] of TABLES.entries()) {
  const id = await invoice('a', deliveredFor(day(-10 - index)) ?? deliveredFor(day(-20 - index)), {
    confirm: true,
    read: true,
    price: 2800 + index * 100,
  });
  sql
    .prepare(
      "INSERT INTO supplier_invoice_removals SELECT company_id,id,delivered_on,keep_until,'early' FROM supplier_invoices WHERE company_id='a' AND id=?",
    )
    .run(id);
  for (const other of TABLES.filter((name) => name !== table))
    sql.prepare(`DELETE FROM ${other} WHERE company_id='a' AND invoice_id=?`).run(id);
  assert.equal(held('a', id)[table] > 0, true, table);
  refuses(
    "DELETE FROM supplier_invoices WHERE company_id='a' AND id=?",
    [id],
    /kept as added/,
    `${table} left`,
  );
  leftOnly.push(id);
}
sql.exec('PRAGMA foreign_keys=ON');
// A record left by an earlier try doesn't stop the job; the first record stays.
assert.deepEqual(await run(), {
  skipped: null,
  removed: 1 + leftOnly.length,
  filesCleared: 0,
  failed: 0,
});
for (const id of leftOnly) assert.equal(held('a', id).supplier_invoices, 0);
assert.equal(held('a', unrecorded).supplier_invoices, 0);
assert.equal(removals().find((r) => r.invoice_id === unrecorded).removed_at, 'early');
assert.equal(milkPrice(), 2800 + (TABLES.length - 1) * 100, 'the costs they changed stay');

// --- The scheduled run: nothing at all without private storage.
const due = await invoice('a', deliveredFor(day(-7)) ?? deliveredFor(day(-8)));
assert.deepEqual(await m.runScheduledInvoiceRemoval({ DB: db }), {
  skipped: 'no_storage',
  removed: 0,
  filesCleared: 0,
  failed: 0,
});
assert.equal(held('a', due).supplier_invoices, 1);

// The Worker runs it on the 15-minute trigger, beside stock summaries, and not on Clover's.
const fixtures = {
  'vinext/server/fetch-handler': 'export default { fetch() {} };',
  './lib/clover-scheduled': 'export const runScheduledCloverSync = async () => ({ cafes: [] });',
  './lib/stock-summary-scheduled':
    'export const runScheduledStockSummary = async () => { globalThis.summaries = (globalThis.summaries ?? 0) + 1; };',
};
writeFileSync(
  '.sites-runtime/supplier-invoice-removal/worker-entry.ts',
  "export { default as worker } from '../../src/worker';",
);
await build({
  entryPoints: ['.sites-runtime/supplier-invoice-removal/worker-entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/supplier-invoice-removal/worker.mjs',
  logLevel: 'error',
  plugins: [
    {
      name: 'worker-fixtures',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(vinext\/server\/fetch-handler|\.\/lib\/(clover-scheduled|stock-summary-scheduled))$/,
          },
          ({ path }) => ({ path, namespace: 'fixture' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents: fixtures[path],
        }));
      },
    },
  ],
});
const { worker } = await import(
  `../.sites-runtime/supplier-invoice-removal/worker.mjs?${Date.now()}`
);
const tick = async (cron) => {
  const work = [];
  worker.scheduled(
    { cron, scheduledTime: Date.now() },
    { DB: db, INVOICE_FILES: bucket },
    { waitUntil: (p) => work.push(p) },
  );
  await Promise.all(work);
};
await tick('*/10 * * * *');
assert.equal(held('a', due).supplier_invoices, 1, 'not on the Clover trigger');
await tick('*/15 * * * *');
assert.equal(globalThis.summaries, 1, 'stock summaries still run');
assert.equal(held('a', due).supplier_invoices, 0, 'removed on the 15-minute trigger');
for (const id of [...edge, recent]) assert.equal(held('a', id).supplier_invoices, 1);
assert.deepEqual(held('b', theirs), otherCompanyRows, 'the other café is untouched throughout');
assert.equal(stored(theirKeys), theirKeys.length);
assert.equal(count('supplier_invoice_removals'), 8 + TABLES.length);

console.log(
  'Supplier invoice removal: seven years, whole, recorded, edges, other cafés and the trigger passed.',
);
