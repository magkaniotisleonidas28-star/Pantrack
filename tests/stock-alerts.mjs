import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// R2b (decision 0015): alerts inside Pantrack for managers and the owner: "ran out" reports and
// products that will probably run out before a delivery (urgent) or the next order (running low).
mkdirSync('.sites-runtime/stock-alerts', { recursive: true });
writeFileSync(
  '.sites-runtime/stock-alerts/entry.ts',
  `export * from '../../src/lib/stock-alerts';
export * from '../../src/lib/d1-stock-alerts';
export * from '../../src/lib/d1-inventory-management';
export { GET } from '../../src/app/api/inventory/alerts/route';`,
);
await build({
  entryPoints: ['.sites-runtime/stock-alerts/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/stock-alerts/bundle.mjs',
  external: ['cloudflare:workers'],
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve(
          { filter: /^@\/(db\/raw|lib\/(chatgpt-auth|company-access|auth|exact-inventory-gate))$/ },
          (args) => ({ path: args.path, namespace: 'fixture' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.alertsDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.alertsUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_user,company)=>company==="a"?{role:globalThis.alertsRole}:null'
                : path.endsWith('lib/auth')
                  ? 'export const audit=()=>({run:async()=>{}});export const csrf=()=>true'
                  : 'export const exactInventoryPreviewEnabled=()=>globalThis.alertsEnabled',
        }));
      },
    },
  ],
});
const m = await import('../.sites-runtime/stock-alerts/bundle.mjs');
const {
  projectRunOut,
  soonestSupplier,
  runOutDay,
  alertLine,
  alertHint,
  readStockAlerts,
  D1InventoryManagementService,
} = m;

// --- Pure projection ------------------------------------------------------------------------
const DAY = 86_400_000;
const dairy = { supplierId: 'd', supplierName: 'Dairy', orderEveryDays: 7, deliveryDays: 2 };
const quick = { supplierId: 'q', supplierName: 'Quick', orderEveryDays: 3, deliveryDays: 1 };
const t0 = new Date('2026-12-08T15:00:00.000Z');
const project = (onHand, perDay, schedules = [dairy]) =>
  projectRunOut({ onHandMinor: String(onHand), perDayMinor: String(perDay), schedules, now: t0 });
// Days left = on hand ÷ daily use; urgent before the soonest delivery, low before the next order.
let p = project(3, 2);
assert.equal(p.kind, 'urgent', '1.5 days left, delivery takes 2');
assert.equal(p.daysLeft, 1.5);
assert.equal(p.runOutAt, new Date(t0.getTime() + 1.5 * DAY).toISOString());
assert.equal(project(4, 2).kind, 'low', 'Exactly 2 days left is not before the delivery');
assert.equal(project(17, 2).kind, 'low', '8.5 days, next order arrives in 9');
assert.equal(project(18, 2).kind, null, '9 days covers the next order');
assert.equal(project(100, 2).kind, null);
// Several suppliers: the soonest delivery decides.
assert.equal(soonestSupplier([dairy, quick]).supplierName, 'Quick');
assert.equal(soonestSupplier([]), null);
p = project(3, 2, [dairy, quick]);
assert.equal(p.kind, 'low', '1.5 days: Quick delivers in 1, next Quick order arrives in 4');
assert.equal(p.supplier.supplierName, 'Quick');
assert.equal(project(1, 2, [quick, dairy]).kind, 'urgent', 'Half a day, before even Quick');
assert.equal(project(9, 2, [dairy, quick]).kind, null, '4.5 days covers the Quick cycle');
// Ties on delivery days go to the shorter cycle, then the name.
const alsoQuick = { ...quick, supplierId: 'q2', supplierName: 'Another', orderEveryDays: 3 };
assert.equal(soonestSupplier([quick, alsoQuick]).supplierName, 'Another');
// Same-day delivery is never urgent while there is stock.
assert.equal(project(1, 2, [{ ...dairy, deliveryDays: 0 }]).kind, 'low');
// Nothing to project from: no stock (shown as out already), no use, no schedule, bad numbers.
assert.equal(project(0, 2), null);
assert.equal(project(-5, 2), null);
assert.equal(project(10, 0), null);
assert.equal(project(10, 2, []), null);
assert.equal(project('x', 2), null);
// Wording: a likely day, never a claim that it is empty.
const local = (days, hour = 12) => {
  const d = new Date(2026, 11, 8, 9);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hour).toISOString();
};
const nine = new Date(2026, 11, 8, 9);
assert.equal(runOutDay(local(0, 18), nine), 'today');
assert.equal(runOutDay(local(1, 1), nine), 'tomorrow');
assert.equal(runOutDay(local(2), nine), 'Thursday', '2026-12-10 is a Thursday');
assert.equal(runOutDay(local(9), nine), 'Dec 17');
const urgent = {
  kind: 'urgent',
  productId: 'milk',
  reportedAt: null,
  reports: 0,
  daysLeft: 1.5,
  runOutAt: local(2),
  supplierName: 'Dairy',
  deliveryDays: 2,
  orderEveryDays: 7,
};
assert.equal(alertLine(urgent, nine), 'Will probably run out by Thursday');
assert.equal(alertHint(urgent), 'Before a delivery could arrive · Dairy, delivery takes 2 days');
assert.equal(
  alertHint({ ...urgent, kind: 'low', deliveryDays: 1 }),
  'Add to the next order · Dairy, delivery takes 1 day',
);
assert.equal(
  alertLine({ ...urgent, kind: 'ran_out', reports: 2, runOutAt: null }, nine),
  'Reported by your team · 2 reports',
);

// --- Database reader --------------------------------------------------------------------------
class Statement {
  constructor(database, query, values = []) {
    Object.assign(this, { database, query, values });
  }
  bind(...values) {
    if (values.length > 100) throw new Error('D1 maximum bound parameters exceeded');
    return new Statement(this.database, this.query, values);
  }
  read(method) {
    const statement = this.database.prepare(this.query);
    statement.setReadBigInts(true);
    const rows = method === 'get' ? [statement.get(...this.values)] : statement.all(...this.values);
    return rows.map(
      (row) =>
        row &&
        Object.fromEntries(
          Object.entries(row).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v]),
        ),
    );
  }
  async first() {
    return this.read('get')[0] ?? null;
  }
  async all() {
    return { success: true, results: this.read('all') };
  }
  runSync() {
    const statement = this.database.prepare(this.query);
    if (/^\s*(SELECT|WITH)\b/i.test(this.query))
      return { success: true, results: statement.all(...this.values), meta: { changes: 0 } };
    const result = statement.run(...this.values);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  }
  async run() {
    return this.runSync();
  }
}
class Database {
  constructor(sql) {
    this.sql = sql;
  }
  prepare(query) {
    return new Statement(this.sql, query);
  }
  async batch(statements) {
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map((statement) => statement.runSync());
      this.sql.exec('COMMIT');
      return results;
    } catch (error) {
      this.sql.exec('ROLLBACK');
      throw error;
    }
  }
}
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const e of JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries)
  sql.exec(readFileSync(`drizzle/${e.tag}.sql`, 'utf8'));
// History ends today, because the route below reads with the real clock.
const base = Date.parse(new Date().toISOString().slice(0, 10)) - 21 * DAY;
const at = (day, hour = 0) => new Date(base + day * DAY + hour * 3_600_000);
let now = at(0);
const clock = { now: () => now };
for (const id of ['a', 'b'])
  sql
    .prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)')
    .run(id, id, now.toISOString());
const db = new Database(sql),
  stock = new D1InventoryManagementService(db, { clock });
const version = (product) =>
  sql
    .prepare("SELECT version FROM inventory_balances_exact WHERE company_id='a' AND product_id=?")
    .get(product).version;
const PRODUCTS = ['milk', 'beans', 'cups', 'tea', 'gone', 'plenty'];
for (const product of PRODUCTS) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run('a', product, JSON.stringify({ id: product, name: product, price: 98765 }));
  await stock.configure({
    companyId: 'a',
    actor: 'owner',
    productId: product,
    operationId: 'setup-' + product,
    stockUnit: { kind: 'curated', id: 'each' },
    purchaseUnitLabel: 'case',
    purchaseAmount: '12',
    openingAmount: '100',
    effectiveAt: now.toISOString(),
  });
}
const move = async (product, amount, day, hour) => {
  now = at(day, hour);
  await stock.recordMovement({
    companyId: 'a',
    productId: product,
    operationId: crypto.randomUUID(),
    expectedVersion: version(product),
    actor: 'owner',
    action: 'use',
    amount: String(amount),
    unitId: 'each',
    effectiveAt: now.toISOString(),
    note: '',
  });
};
const count = async (product, amount, day) => {
  now = at(day);
  await stock.recordCount({
    companyId: 'a',
    productId: product,
    operationId: crypto.randomUUID(),
    expectedVersion: version(product),
    actor: 'owner',
    amount: String(amount),
    unitId: 'each',
    effectiveAt: now.toISOString(),
    note: '',
  });
};
// Every product but cups: 3 a day measured (counts 70 then 40, 2 a day recorded).
const measured = ['milk', 'beans', 'tea', 'gone', 'plenty'];
for (let day = 0; day < 20; day += 1) {
  if (day === 10) for (const product of measured) await count(product, 70, 10);
  for (const product of measured) await move(product, 2, day, 12);
  await move('cups', 1, day, 12);
}
for (const product of measured) await count(product, 40, 20);
// Recorded use after the last count brings the estimates down: milk to 5 (1.7 days), beans to 7
// (2.3 days), plenty stays at 40 (13.3 days).
await move('milk', 35, 20, 12);
await move('beans', 33, 20, 12);
const supplier = (id, name, rhythm) => {
  sql.prepare("INSERT INTO purchasing_suppliers VALUES('a',?,1,'active',?,'t')").run(id, name);
  sql
    .prepare("INSERT INTO purchasing_supplier_versions VALUES('a',?,1,?)")
    .run(
      id,
      JSON.stringify({
        companyId: 'a',
        id,
        version: 1,
        status: 'active',
        profile: { name, deliveryRhythm: rhythm },
      }),
    );
};
supplier('dairy', 'Dairy', { orderEveryDays: 7, deliveryDays: 2 });
supplier('quick', 'Quick', { orderEveryDays: 3, deliveryDays: 1 });
const map = (id, supplierId, product) =>
  sql
    .prepare("INSERT INTO purchasing_mappings VALUES('a',?,1,'active',?,'acct','loc',?,?,'t')")
    .run(id, supplierId, product, id);
map('m1', 'dairy', 'milk');
map('m2', 'dairy', 'beans');
map('m3', 'quick', 'beans');
map('m4', 'dairy', 'tea');
map('m5', 'dairy', 'plenty');
map('m6', 'dairy', 'gone');
// Cups have no counts after opening, so there is not enough to say.
// Tea ran out (two open reports); a removed product's report is not shown.
const report = (id, product, day) =>
  sql
    .prepare("INSERT INTO run_out_reports VALUES('a',?,?,'u','staff@example.test','',?)")
    .run(id, product, at(day, 8).toISOString());
report('r1', 'tea', 20);
report('r2', 'tea', 21);
report('r3', 'gone', 20);
sql
  .prepare("UPDATE products SET data=json_set(data,'$.removedAt',?) WHERE owner='a' AND id='gone'")
  .run(at(20).toISOString());
now = new Date(at(21).getTime() + 60_000);
const table = (name) => JSON.stringify(sql.prepare(`SELECT * FROM ${name}`).all());
const STORED = [
  'inventory_balances_exact',
  'inventory_events_exact',
  'run_out_reports',
  'run_out_resolutions',
  'replenishment_settings_versions',
];
const before = STORED.map(table);
let view = await readStockAlerts(db, 'a', { clock });
const kinds = view.alerts.map((a) => [a.productId, a.kind]);
assert.deepEqual(kinds, [
  ['tea', 'ran_out'],
  ['milk', 'urgent'],
  ['beans', 'low'],
]);
const [tea, milk, beans] = view.alerts;
assert.equal(tea.reports, 2);
assert.equal(tea.reportedAt, at(20, 8).toISOString(), 'The first open report');
assert.equal(milk.daysLeft, 1.7);
assert.equal(milk.supplierName, 'Dairy');
assert.equal(milk.deliveryDays, 2);
assert.equal(milk.runOutAt, new Date(now.getTime() + (5 / 3) * DAY).toISOString());
assert.equal(beans.supplierName, 'Quick', 'Soonest delivery of two suppliers');
assert.equal(beans.daysLeft, 2.3, '2.3 days: after Quick’s 1-day delivery, before its next order');
assert.equal(view.notEnoughToSay, 1, 'Cups');
assert.deepEqual(STORED.map(table), before, 'Reading alerts changes nothing');
assert.deepEqual(await readStockAlerts(db, 'b', { clock }), {
  alerts: [],
  notEnoughToSay: 0,
  expiry: [],
});
// Alerts go away by themselves: a manager dismisses tea's reports, a delivery brings milk up.
for (const id of ['r1', 'r2'])
  sql
    .prepare("INSERT INTO run_out_resolutions VALUES('a',?,'op','dismissed',NULL,'m',?)")
    .run(id, now.toISOString());
const deliveryAt = now;
await stock.recordMovement({
  companyId: 'a',
  productId: 'milk',
  operationId: crypto.randomUUID(),
  expectedVersion: version('milk'),
  actor: 'owner',
  action: 'receive',
  amount: '60',
  unitId: 'each',
  effectiveAt: deliveryAt.toISOString(),
  note: '',
});
now = new Date(deliveryAt.getTime() + 60_000);
view = await readStockAlerts(db, 'a', { clock });
assert.deepEqual(
  view.alerts.map((a) => [a.productId, a.kind]),
  [['beans', 'low']],
  'Tea dismissed; milk at 65 covers 21 days',
);
// With nothing left and no report, beans are shown as out on Stock and in To do, not here.
await count('beans', 0, 21);
now = new Date(at(21).getTime() + 120_000);
assert.deepEqual((await readStockAlerts(db, 'a', { clock })).alerts, [], 'Out is in To do');

// --- Route ------------------------------------------------------------------------------------
globalThis.alertsDb = db;
globalThis.alertsEnabled = true;
report('r4', 'plenty', 21);
const get = (company) =>
  m.GET(new Request('https://app.local/api/inventory/alerts?companyId=' + company));
globalThis.alertsUser = null;
assert.equal((await get('a')).status, 401, 'Anonymous');
globalThis.alertsUser = { userId: 'u', email: 'u@example.test' };
globalThis.alertsRole = 'manager';
assert.equal((await get('b')).status, 403, 'Another café');
globalThis.alertsRole = 'employee';
assert.equal((await get('a')).status, 403, 'Staff don’t see alerts');
for (const role of ['manager', 'owner']) {
  globalThis.alertsRole = role;
  const response = await get('a');
  assert.equal(response.status, 200, role);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const text = await response.text();
  assert.deepEqual(
    JSON.parse(text).alerts.map((a) => [a.productId, a.kind]),
    [['plenty', 'ran_out']],
  );
  assert.ok(!text.includes('98765'), 'No prices');
  assert.doesNotMatch(text, /"(price|[A-Za-z_]*[Cc]ost[A-Za-z_]*|total[A-Za-z_]*)"\s*:/);
  assert.ok(!text.includes('staff@example.test'), 'No reporter details');
}
globalThis.alertsEnabled = false;
assert.equal((await get('a')).status, 404, 'Needs exact stock');
console.log('stock alerts: projection, reader and route checks passed');
