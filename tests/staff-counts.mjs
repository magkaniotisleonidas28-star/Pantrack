import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Café account step S5a (decision 0013): Staff count stock without approval. A Staff count
// "far off" (more than 25% and more than one everyday unit: one carton for milk counted in
// cartons, one bag for coffee kept in grams)
// asks "Are you sure?" and saves when confirmed; managers are not asked. Staff may count and
// nothing else, and the name tapped is saved with the count.
const out = '.sites-runtime/staff-counts';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export { D1InventoryManagementService, InventoryManagementError } from '../../src/lib/d1-inventory-management';
export { recordPackageStock } from '../../src/lib/d1-stock-pack';
export * as route from '../../src/app/api/inventory/route';
export { permitted, routePermission } from '../../src/lib/authorization';`,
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
      name: 'counts',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^@\/(db\/raw|lib\/(chatgpt-auth|company-access|exact-inventory-gate))$|^next\/headers$|^cloudflare:workers$/,
          },
          (a) => ({ path: a.path, namespace: 'counts' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'counts' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.countsDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.countsUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_u,company)=>company==="a"?{role:globalThis.countsRole,memberRole:"owner"}:null'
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
globalThis.countsDb = db;
sql.prepare("INSERT INTO companies(id,name,created) VALUES('a','a','now')").run();
let clock = Date.parse('2026-04-01T08:00:00.000Z');
const tick = () => new Date((clock += 60_000)).toISOString();
const stock = new m.D1InventoryManagementService(db);
// Milk in cartons, bought in cases of 12; beans in grams, bought in 1 kg bags.
// (Setting up a product always takes an opening count, so later counts are compared with it.)
for (const [id, unit, pack, opening] of [
  ['milk', 'each', '12', '90'],
  ['beans', 'g', '1000', '1500'],
  // Syrup in mL, bought in 750 mL bottles: Staff count full bottles plus ¼, ½ or ¾ of one.
  ['syrup', 'mL', '750', '1800'],
]) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run('a', id, JSON.stringify({ id, name: id }));
  await stock.configure({
    companyId: 'a',
    actor: 'owner@example.test',
    productId: id,
    operationId: 'setup-' + id,
    stockUnit: { kind: 'curated', id: unit },
    purchaseUnitLabel: 'case',
    purchaseAmount: pack,
    openingAmount: opening,
    effectiveAt: tick(),
  });
}
const balance = (id) =>
  sql
    .prepare(
      "SELECT on_hand_minor,version FROM inventory_balances_exact WHERE company_id='a' AND product_id=?",
    )
    .get(id);
const count = (productId, amount, unitId, farOff) =>
  stock.recordCount({
    companyId: 'a',
    productId,
    operationId: crypto.randomUUID(),
    actor: 'cafe@example.test',
    expectedVersion: balance(productId).version,
    amount,
    unitId,
    effectiveAt: tick(),
    note: '',
    ...(farOff ? { farOff } : {}),
  });
const farOff = (error) => error instanceof m.InventoryManagementError && error.code === 'far_off';

// --- Close to what Pantrack expects: saved without a question.
await count('milk', '80', 'each', { confirmed: false });
assert.equal(balance('milk').on_hand_minor, '80', '80 of 90 is 11% off');
// More than 25% and more than one carton off: asks first, and saves nothing until confirmed.
const before = balance('milk');
await assert.rejects(count('milk', '50', 'each', { confirmed: false }), (e) => {
  assert.ok(farOff(e));
  assert.match(e.message, /expected about 80 each, and this count says 50/);
  return true;
});
assert.deepEqual(balance('milk'), before, 'Nothing saved while asking');
await count('milk', '50', 'each', { confirmed: true });
assert.equal(balance('milk').on_hand_minor, '50', 'Saved once confirmed');
// More than 25% but less than one bag: not far off (1500 g -> 1000 g is 500 g, under a 1 kg bag).
await count('beans', '1000', 'g', { confirmed: false });
assert.equal(balance('beans').on_hand_minor, '1000000000', '1000 g (kept in millionths)');
// More than a bag and more than 25%: asked (1000 g -> 2500 g).
await assert.rejects(count('beans', '2500', 'g', { confirmed: false }), farOff);
// More than one carton but less than 25%: not far off.
await assert.rejects(count('milk', '36', 'each', { confirmed: false }), farOff, '50 -> 36: asked');
await count('milk', '40', 'each', { confirmed: false });
assert.equal(balance('milk').on_hand_minor, '40', '50 -> 40 is 20%: not asked');
// More than 25% but only one carton (3 -> 2): not far off; a case of 12 is not the measure.
await count('milk', '3', 'each', { confirmed: true });
await count('milk', '2', 'each', { confirmed: false });
assert.equal(balance('milk').on_hand_minor, '2', '3 -> 2 is one carton: not asked');
await assert.rejects(
  count('milk', '9', 'each', { confirmed: false }),
  farOff,
  '2 -> 9 is 7 cartons',
);
// A manager's count (no Staff check) is never asked.
await count('milk', '1', 'each');
assert.equal(balance('milk').on_hand_minor, '1');

// --- Counting in full packs plus loose ones is checked the same way.
const packCount = (packages, remainder, farOffInput) =>
  m.recordPackageStock(db, {
    companyId: 'a',
    productId: 'milk',
    operationId: crypto.randomUUID(),
    actor: 'cafe@example.test',
    configId: sql
      .prepare(
        "SELECT config_id FROM inventory_balances_exact WHERE company_id='a' AND product_id='milk'",
      )
      .get().config_id,
    expectedVersion: balance('milk').version,
    action: 'count',
    quantity: { packages, remainder, remainderUnitId: 'each' },
    effectiveAt: tick(),
    note: '',
    ...(farOffInput ? { farOff: farOffInput } : {}),
  });
await assert.rejects(packCount('3', '0', { confirmed: false }), farOff, '1 -> 36 is far off');
assert.equal(balance('milk').on_hand_minor, '1');
await packCount('3', '0', { confirmed: true });
assert.equal(balance('milk').on_hand_minor, '36', 'Three cases of 12');
await packCount('2', '10', { confirmed: false });
assert.equal(balance('milk').on_hand_minor, '34', '36 -> 34 is close');

// --- The route: Staff may count, are asked when far off, and may do nothing else.
const request = (body, headers = {}) =>
  m.route.POST(
    new Request('https://app.local/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.local', ...headers },
      body: JSON.stringify({ companyId: 'a', ...body }),
    }),
  );
const countBody = (amount, extra = {}) => ({
  action: 'countExact',
  productId: 'milk',
  operationId: crypto.randomUUID(),
  expectedVersion: balance('milk').version,
  amount,
  unitId: 'each',
  effectiveAt: tick(),
  note: '',
  ...extra,
});
globalThis.countsUser = {
  userId: 'u-cafe',
  email: 'cafe@example.test',
  level: 'staff',
  deviceId: 'dev-1',
};
globalThis.countsRole = 'employee';
let r = await request(countBody('33'));
assert.equal(r.status, 200, await r.clone().text());
r = await request(countBody('3'));
assert.equal(r.status, 409);
const body = await r.json();
assert.equal(body.code, 'far_off');
assert.match(body.error, /expected about 33 each/);
const confirmed = countBody('3', { confirmFarOff: true });
r = await request(confirmed, { 'X-Pantrack-Staff-Name': 'skip' });
assert.equal(r.status, 200);
assert.equal(balance('milk').on_hand_minor, '3');
// Repeating the same confirmed count is the same count.
r = await request(confirmed, { 'X-Pantrack-Staff-Name': 'skip' });
assert.equal(r.status, 200);
assert.equal(
  sql
    .prepare('SELECT count(*) n FROM inventory_reconciliations WHERE id=?')
    .get('count:' + confirmed.operationId).n,
  1,
);
// The entry records Staff, the device, and the skipped name.
const named = sql
  .prepare('SELECT kind,skipped,device_id,level FROM cafe_entry_names WHERE operation_id=?')
  .get(confirmed.operationId);
assert.deepEqual({ ...named }, { kind: 'count', skipped: 1, device_id: 'dev-1', level: 'staff' });
// A pack count by Staff works through the route too.
r = await request({
  action: 'packageStockExact',
  productId: 'milk',
  operationId: crypto.randomUUID(),
  configId: sql
    .prepare(
      "SELECT config_id FROM inventory_balances_exact WHERE company_id='a' AND product_id='milk'",
    )
    .get().config_id,
  expectedVersion: balance('milk').version,
  movement: 'count',
  quantity: { packages: '0', remainder: '4', remainderUnitId: 'each' },
  effectiveAt: tick(),
  note: '',
});
assert.equal(r.status, 200, await r.clone().text());
// Two full bottles and half of the open one: 1875 mL (step 2), as the Staff count sends it.
r = await request({
  action: 'packageStockExact',
  productId: 'syrup',
  operationId: crypto.randomUUID(),
  configId: sql
    .prepare(
      "SELECT config_id FROM inventory_balances_exact WHERE company_id='a' AND product_id='syrup'",
    )
    .get().config_id,
  expectedVersion: balance('syrup').version,
  movement: 'count',
  quantity: { packages: '2', remainder: '375', remainderUnitId: 'mL' },
  effectiveAt: tick(),
  note: '',
});
assert.equal(r.status, 200, await r.clone().text());
assert.equal(balance('syrup').on_hand_minor, '1875000000', '2½ bottles of 750 mL (millionths)');
// Anything else is still a manager's: receiving, other movements, setup.
for (const other of [
  {
    action: 'packageStockExact',
    productId: 'milk',
    operationId: crypto.randomUUID(),
    configId: 'x',
    expectedVersion: 0,
    movement: 'receive',
    quantity: { packages: '1', remainder: '0', remainderUnitId: 'each' },
    effectiveAt: tick(),
    note: '',
  },
  {
    action: 'movementExact',
    productId: 'milk',
    operationId: crypto.randomUUID(),
    expectedVersion: balance('milk').version,
    movement: 'receive',
    amount: '5',
    unitId: 'each',
    effectiveAt: tick(),
    note: '',
  },
]) {
  r = await request(other);
  assert.equal(r.status, 403, other.action + ' ' + other.movement);
}
// The shared gate lets Staff through only for a count; a pack request must say "count".
const staffMay = (action, movement) =>
  m.permitted('employee', m.routePermission('inventory', 'POST', action, movement));
assert.equal(staffMay('countExact'), true);
assert.equal(staffMay('packageStockExact', 'count'), true);
for (const movement of ['receive', 'incoming', undefined])
  assert.equal(staffMay('packageStockExact', movement), false, String(movement));
for (const action of ['movementExact', 'configureExact', 'createStockExact', 'count', undefined])
  assert.equal(staffMay(action), false, String(action));
// A manager is not asked, even far off.
globalThis.countsUser = { userId: 'u-cafe', email: 'cafe@example.test', level: 'manager' };
globalThis.countsRole = 'manager';
r = await request(countBody('300'));
assert.equal(r.status, 200);
assert.equal(balance('milk').on_hand_minor, '300');
console.log(
  'PASS: Staff count stock: far-off counts ask first; managers are not asked; Staff only count.',
);
