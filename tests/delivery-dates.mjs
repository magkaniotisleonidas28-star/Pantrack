import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Expiry step R3b (decision 0016): "Keeps for N days" is optional for each product, set or
// cleared by managers and the owner. A delivery of such a product is saved with its use-by
// date (delivery day + N, or the date typed from the package), together or not at all; a
// retried delivery adds no second date. Staff can't change the setting or receive deliveries.
const out = '.sites-runtime/delivery-dates';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export { D1InventoryManagementService, InventoryManagementError } from '../../src/lib/d1-inventory-management';
export { withDeliveryDate, keepsForDays } from '../../src/lib/d1-delivery-dates';
export * as dates from '../../src/lib/delivery-dates';
export * as route from '../../src/app/api/inventory/route';
export * as workspace from '../../src/app/api/workspace/route';`,
);
await build({
  entryPoints: [`${out}/entry.ts`],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
  define: { __PANTRACK_LOCAL_AUTH_KEY__: '""' },
  plugins: [
    {
      name: 'dates',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^@\/(db\/raw|lib\/(chatgpt-auth|company-access|exact-inventory-gate))$|^next\/headers$|^cloudflare:workers$/,
          },
          (a) => ({ path: a.path, namespace: 'dates' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'dates' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.datesDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.datesUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_u,company)=>company==="a"?{role:globalThis.datesRole,memberRole:"owner"}:null'
                : path === 'next/headers'
                  ? 'export async function headers(){return new Headers()}'
                  : path === 'cloudflare:workers'
                    ? 'export const env={APP_ORIGIN:"https://app.local"}'
                    : 'export const exactInventoryPreviewEnabled=()=>true',
        }));
      },
    },
  ],
});
const m = await import(`../${out}/bundle.mjs`);
const d = m.dates;

// --- The date rules shared by the Receive form and the server.
assert.ok(d.validDay('2026-12-08'));
assert.ok(!d.validDay('2026-02-30'), 'Not a real day');
assert.ok(!d.validDay('12/08/2026'));
assert.equal(d.addDays('2026-12-28', 7), '2027-01-04');
assert.equal(d.calculatedUseBy('2026-12-08T21:30:00', 7), '2026-12-15', 'The local delivery day + N');
assert.equal(d.calculatedUseBy('2026-12-08T21:30:00', 0), null, 'At least one day');
assert.ok(d.validKeepsFor(1) && d.validKeepsFor(730));
assert.ok(!d.validKeepsFor(0) && !d.validKeepsFor(731) && !d.validKeepsFor(2.5));
assert.equal(d.printedDateProblem('2026-12-20', '2026-12-08'), null);
assert.match(d.printedDateProblem('2026-12-07', '2026-12-08'), /before the delivery/);
assert.match(d.printedDateProblem('2030-01-01', '2026-12-08'), /over 3 years/);
assert.match(d.printedDateProblem('', '2026-12-08'), /Enter the date/);
// The server knows UTC only, so the worked-out date may be a day either side.
const at = '2026-12-09T02:30:00.000Z'; // the evening of Dec 8 in New York
assert.equal(d.checkUseBy({ date: '2026-12-15', printed: false }, at, 7), null, 'Local day');
assert.equal(d.checkUseBy({ date: '2026-12-16', printed: false }, at, 7), null, 'UTC day');
assert.match(d.checkUseBy({ date: '2026-12-18', printed: false }, at, 7), /doesn’t match/);
assert.equal(d.checkUseBy({ date: '2026-12-08', printed: true }, at, 7), null, 'Local day');
assert.match(d.checkUseBy({ date: '2026-12-01', printed: true }, at, 7), /before the delivery/);
assert.match(d.checkUseBy({ date: '2031-01-01', printed: true }, at, 7), /over 3 years/);
assert.match(d.checkUseBy({ date: '2026-13-01', printed: true }, at, 7), /real date/);
assert.equal(d.shortDay('2026-12-15', '2026-12-08'), 'Dec 15');
assert.equal(d.shortDay('2027-01-04', '2026-12-08'), 'Jan 4, 2027');

// --- A database with every migration.
class Statement {
  constructor(database, query, values = []) {
    Object.assign(this, { database, query, values });
  }
  bind(...values) {
    return new Statement(this.database, this.query, values);
  }
  async first() {
    return this.database.prepare(this.query).get(...this.values) ?? null;
  }
  async all() {
    return { success: true, results: this.database.prepare(this.query).all(...this.values) };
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
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const e of JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries)
  sql.exec(readFileSync(`drizzle/${e.tag}.sql`, 'utf8'));
const db = {
  prepare: (query) => new Statement(sql, query),
  batch: async (statements) => {
    sql.exec('BEGIN');
    try {
      const results = statements.map((s) => s.runSync());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};
globalThis.datesDb = db;
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');
let clock = Date.parse('2026-12-01T15:00:00.000Z');
const tick = () => new Date((clock += 60_000)).toISOString();
const product = (id, extra = {}) => ({
  id,
  name: id,
  supplier: 'Northline Dairy',
  sku: 'ND-' + id,
  pack: '12 cartons',
  unit: 'case',
  price: 2400,
  category: 'Dairy',
  url: '',
  sample: false,
  ...extra,
});
const stock = new m.D1InventoryManagementService(db);
// Milk keeps for 7 days; cups don't expire. Both are counted in single items, 12 to a case.
for (const [id, extra] of [
  ['milk', { keepsForDays: 7 }],
  ['cups', {}],
]) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run('a', id, JSON.stringify(product(id, extra)));
  await stock.configure({
    companyId: 'a',
    actor: 'owner@example.test',
    productId: id,
    operationId: 'setup-' + id,
    stockUnit: { kind: 'curated', id: 'each' },
    purchaseUnitLabel: 'case',
    purchaseAmount: '12',
    openingAmount: '10',
    effectiveAt: tick(),
  });
}
const balance = (id) =>
  sql
    .prepare(
      "SELECT config_id,on_hand_minor,version FROM inventory_balances_exact WHERE company_id='a' AND product_id=?",
    )
    .get(id);
const dates = () =>
  sql
    .prepare(
      "SELECT event_id,product_id,use_by,source,keeps_for_days,recorded_by FROM inventory_delivery_dates WHERE company_id='a' ORDER BY recorded_at,event_id",
    )
    .all()
    .map((row) => ({ ...row }));
const events = (id) =>
  sql
    .prepare(
      "SELECT count(*) n FROM inventory_events_exact WHERE company_id='a' AND product_id=? AND action='receive'",
    )
    .get(id).n;

const post = (handler, path, body, headers = {}) =>
  handler(
    new Request('https://app.local/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.local', ...headers },
      body: JSON.stringify({ companyId: 'a', ...body }),
    }),
  );
const inventory = (body) => post(m.route.POST, 'inventory', body);
const packs = (productId, packages, extra = {}) => ({
  action: 'packageStockExact',
  productId,
  operationId: crypto.randomUUID(),
  configId: balance(productId).config_id,
  expectedVersion: balance(productId).version,
  movement: 'receive',
  quantity: { packages, remainder: '0', remainderUnitId: 'each' },
  effectiveAt: tick(),
  note: '',
  ...extra,
});
const exact = (productId, amount, extra = {}) => ({
  action: 'movementExact',
  productId,
  operationId: crypto.randomUUID(),
  expectedVersion: balance(productId).version,
  movement: 'receive',
  amount,
  unitId: 'each',
  effectiveAt: tick(),
  note: '',
  ...extra,
});
const sevenDaysOn = (body) => d.addDays(body.effectiveAt.slice(0, 10), 7);

globalThis.datesUser = { userId: 'u-manager', email: 'manager@example.test', level: 'manager' };
globalThis.datesRole = 'manager';

// --- A manager receives two cases of milk: the delivery and its date are saved together.
const first = packs('milk', '2');
first.useBy = { date: sevenDaysOn(first), printed: false };
let r = await inventory(first);
assert.equal(r.status, 200, await r.clone().text());
assert.equal(balance('milk').on_hand_minor, '34', '10 + 2 cases of 12');
assert.deepEqual(dates(), [
  {
    event_id: 'movement:' + first.operationId,
    product_id: 'milk',
    use_by: '2026-12-08',
    source: 'calculated',
    keeps_for_days: 7,
    recorded_by: 'manager@example.test',
  },
]);
// Sending the same delivery again (an uncertain retry) saves nothing more.
r = await inventory(first);
assert.equal(r.status, 200);
assert.equal(balance('milk').on_hand_minor, '34');
assert.equal(dates().length, 1, 'No second date');
// The same reference with a different date is refused, and the first date stays.
r = await inventory({ ...first, useBy: { date: '2026-12-09', printed: false } });
assert.equal(r.status, 409);
assert.equal((await r.json()).code, 'operation_conflict');
assert.equal(dates()[0].use_by, '2026-12-08');

// --- An exact amount, with the date typed from the package.
const typed = exact('milk', '6', { useBy: { date: '2026-12-12', printed: true } });
r = await inventory(typed);
assert.equal(r.status, 200, await r.clone().text());
assert.equal(balance('milk').on_hand_minor, '40');
assert.deepEqual(
  dates().map((row) => [row.event_id, row.use_by, row.source]),
  [
    ['movement:' + first.operationId, '2026-12-08', 'calculated'],
    ['movement:' + typed.operationId, '2026-12-12', 'printed'],
  ],
);

// --- Dates are checked; a refused date saves neither the date nor the delivery.
const refused = async (body, status, pattern) => {
  const before = { stock: balance(body.productId), dates: dates(), events: events(body.productId) };
  const response = await inventory(body);
  assert.equal(response.status, status, await response.clone().text());
  if (pattern) assert.match((await response.json()).error, pattern);
  assert.deepEqual(
    { stock: balance(body.productId), dates: dates(), events: events(body.productId) },
    before,
    'Nothing saved',
  );
};
await refused(
  packs('milk', '1', { useBy: { date: '2026-11-20', printed: true } }),
  400,
  /before the delivery/,
);
await refused(
  packs('milk', '1', { useBy: { date: '2030-06-01', printed: true } }),
  400,
  /over 3 years/,
);
await refused(
  packs('milk', '1', { useBy: { date: '2026-12-20', printed: false } }),
  400,
  /doesn’t match/,
);
await refused(packs('milk', '1', { useBy: { date: 'soon', printed: true } }), 400, /real date/);
// A delivery of milk without its date (the setting changed after the form opened).
await refused(packs('milk', '1'), 409, /now keeps for 7 days/);
// Cups have no "Keeps for": a date is refused, and a delivery without one gets none.
await refused(
  packs('cups', '1', { useBy: { date: '2026-12-09', printed: true } }),
  409,
  /no longer has/,
);
r = await inventory(packs('cups', '1'));
assert.equal(r.status, 200);
assert.equal(dates().length, 2, 'Cups get no date');
// A date only goes with a delivery.
await refused(
  exact('milk', '5', { movement: 'incoming', useBy: { date: '2026-12-09', printed: true } }),
  400,
  /goes with a delivery/,
);

// --- The date and the delivery share one batch, guarded by the same stock version.
const guardInput = (version, operationId = crypto.randomUUID()) => ({
  companyId: 'a',
  productId: 'milk',
  operationId,
  expectedVersion: version,
  effectiveAt: '2026-12-02T10:00:00.000Z',
  actor: 'manager@example.test',
  useBy: { date: '2026-12-09', printed: false },
});
// The rest of the batch fails: the date isn't kept either.
await assert.rejects(
  m.withDeliveryDate(db, guardInput(balance('milk').version), (extra) =>
    db.batch([
      ...extra,
      db.prepare("INSERT INTO inventory_delivery_dates VALUES('a','x','milk','bad','calculated',7,'t','t')"),
    ]),
  ),
);
assert.equal(dates().length, 2, 'Rolled back with the delivery');
// Stock moved on since the form opened: no date is written, and the save reports it.
await assert.rejects(
  m.withDeliveryDate(db, guardInput(balance('milk').version - 1), (extra) => db.batch(extra)),
  (error) => error.code === 'operation_conflict',
);
assert.equal(dates().length, 2);

// --- A retry after the setting was cleared still finds the saved delivery.
sql
  .prepare("UPDATE products SET data=json_remove(data,'$.keepsForDays') WHERE owner='a' AND id='milk'")
  .run();
assert.equal(await m.keepsForDays(db, 'a', 'milk'), null);
r = await inventory(typed);
assert.equal(r.status, 200, 'Replay of a saved delivery');
assert.equal(dates().length, 2);
sql
  .prepare("UPDATE products SET data=json_set(data,'$.keepsForDays',7) WHERE owner='a' AND id='milk'")
  .run();

// --- Dates are kept as recorded.
assert.throws(() => sql.exec("UPDATE inventory_delivery_dates SET use_by='2027-01-01'"), /kept as recorded/);
assert.throws(() => sql.exec('DELETE FROM inventory_delivery_dates'), /kept as recorded/);

// --- Staff can't receive deliveries; signed-out and other cafés are refused.
globalThis.datesUser = { userId: 'u-staff', email: 'cafe@example.test', level: 'staff', deviceId: 'dev-1' };
globalThis.datesRole = 'employee';
const staffDelivery = packs('milk', '1');
staffDelivery.useBy = { date: sevenDaysOn(staffDelivery), printed: false };
await refused(staffDelivery, 403);
globalThis.datesUser = null;
await refused(staffDelivery, 401);
globalThis.datesUser = { userId: 'u-manager', email: 'manager@example.test', level: 'manager' };
globalThis.datesRole = 'manager';
r = await post(m.route.POST, 'inventory', { ...staffDelivery, companyId: 'b' });
assert.equal(r.status, 403, 'Another café');
assert.equal(dates().length, 2);

// --- "Keeps for N days" on the product: managers and the owner set or clear it.
const workspace = (productBody, extra = {}) =>
  post(m.workspace.POST, 'workspace', { action: 'product', product: productBody, ...extra });
const stored = (id) =>
  JSON.parse(sql.prepare("SELECT data FROM products WHERE owner='a' AND id=?").get(id).data);
for (const role of ['manager', 'owner']) {
  globalThis.datesRole = role;
  r = await workspace(product('cups', { keepsForDays: 30 }));
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(stored('cups').keepsForDays, 30, role + ' sets it');
  r = await workspace(product('cups'));
  assert.equal(r.status, 200);
  assert.equal('keepsForDays' in stored('cups'), false, role + ' clears it');
}
for (const bad of [0, 731, 2.5, '7'])
  assert.equal((await workspace(product('cups', { keepsForDays: bad }))).status, 400, String(bad));
assert.equal('keepsForDays' in stored('cups'), false);
globalThis.datesRole = 'employee';
r = await workspace(product('cups', { keepsForDays: 3 }));
assert.equal(r.status, 403, 'Staff can’t change it');
globalThis.datesRole = 'manager';
r = await post(m.workspace.POST, 'workspace', {
  action: 'product',
  product: product('cups', { keepsForDays: 3 }),
  companyId: 'b',
});
assert.equal(r.status, 403, 'Another café');
globalThis.datesUser = null;
assert.equal((await workspace(product('cups', { keepsForDays: 3 }))).status, 401);
assert.equal('keepsForDays' in stored('cups'), false, 'Unchanged by refused requests');

// Staff see the setting (for the tablet list later), but no price.
globalThis.datesUser = { userId: 'u-staff', email: 'cafe@example.test', level: 'staff', deviceId: 'dev-1' };
globalThis.datesRole = 'employee';
r = await m.workspace.GET(new Request('https://app.local/api/workspace?companyId=a'));
const milk = (await r.json()).products.find((p) => p.id === 'milk');
assert.equal(milk.keepsForDays, 7);
assert.equal('price' in milk, false);

console.log('Delivery dates: keeps-for setting, dates saved with deliveries, checks and levels passed.');
