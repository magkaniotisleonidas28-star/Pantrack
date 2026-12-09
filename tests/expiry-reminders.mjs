import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Expiry step R3c (decision 0016): "Use soon" (from 2 days before) and "Expired" (from the date)
// for what's left of each dated delivery, assuming the oldest stock is used first. An expired
// delivery can be recorded as waste with the amount filled in and editable; saving clears the
// delivery, so its reminder goes away. Reading reminders changes nothing.
const out = '.sites-runtime/expiry-reminders';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export { D1InventoryManagementService } from '../../src/lib/d1-inventory-management';
export { readExpiryReminders, amountInUnit } from '../../src/lib/d1-expiry-reminders';
export { withClearance } from '../../src/lib/d1-delivery-dates';
export { readStockAlerts } from '../../src/lib/d1-stock-alerts';
export { curatedUnit, customUnit } from '../../src/lib/inventory-quantities';
export * as x from '../../src/lib/expiry-reminders';
export * as dates from '../../src/lib/delivery-dates';
export * as inventory from '../../src/app/api/inventory/route';
export * as waste from '../../src/app/api/waste/route';
export * as alerts from '../../src/app/api/inventory/alerts/route';
export * as expiry from '../../src/app/api/inventory/expiry/route';`,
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
      name: 'expiry',
      setup(b) {
        // The waste route imports sign-in and the stock switch by relative path.
        b.onResolve(
          {
            filter:
              /^@\/db\/raw$|(^@\/lib\/|^\.\/)(chatgpt-auth|company-access|exact-inventory-gate)$|^next\/headers$|^cloudflare:workers$/,
          },
          (a) => ({ path: a.path, namespace: 'expiry' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'expiry' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.expiryDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.expiryUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_u,company)=>company==="a"?{role:globalThis.expiryRole,memberRole:"owner"}:null'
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
const x = m.x;

// --- What's left: on hand goes to the newest deliveries first.
const add = (eventId, effectiveAt, addedMinor, useBy = null, cleared = false) => ({
  eventId,
  effectiveAt,
  recordedAt: effectiveAt,
  addedMinor,
  useBy,
  cleared,
});
const older = add('old', '2026-12-01T10:00:00Z', '12', '2026-12-08');
const newer = add('new', '2026-12-04T10:00:00Z', '12', '2026-12-11');
const left = (onHand, list) => x.whatIsLeft(onHand, list).map((d) => [d.eventId, d.leftMinor]);
assert.deepEqual(left('18', [older, newer]), [
  ['new', '12'],
  ['old', '6'],
]);
assert.deepEqual(left('10', [older, newer]), [['new', '10']], 'The older delivery is used up');
assert.deepEqual(
  left('40', [older, newer]),
  [
    ['new', '12'],
    ['old', '12'],
  ],
  'Anything beyond the deliveries is older stock',
);
assert.deepEqual(left('0', [older, newer]), []);
assert.deepEqual(
  left('18', [older, add('undated', '2026-12-04T10:00:00Z', '12')]),
  [['old', '6']],
  'An undated delivery takes its share but has no reminder',
);
assert.deepEqual(
  left('18', [{ ...older, cleared: true }, newer]),
  [['new', '12']],
  'A cleared delivery has nothing left',
);
assert.deepEqual(
  left('15', [
    add('b', '2026-12-04T10:00:00Z', '12', '2026-12-11'),
    { ...add('a', '2026-12-04T10:00:00Z', '12', '2026-12-10'), recordedAt: '2026-12-05T00:00:00Z' },
  ]),
  [
    ['a', '12'],
    ['b', '3'],
  ],
  'Same delivery time: the later recorded counts as newer',
);
// Reminder days, and which day counts as today.
assert.equal(x.expiryKind('2026-12-08', '2026-12-08'), 'expired', 'On the day');
assert.equal(x.expiryKind('2026-12-01', '2026-12-08'), 'expired');
assert.equal(x.expiryKind('2026-12-09', '2026-12-08'), 'use_soon');
assert.equal(x.expiryKind('2026-12-10', '2026-12-08'), 'use_soon', '2 days before');
assert.equal(x.expiryKind('2026-12-11', '2026-12-08'), null);
const noon = new Date('2026-12-08T12:00:00Z');
assert.equal(x.reminderDay('2026-12-07', noon), '2026-12-07', 'A device a day behind');
assert.equal(x.reminderDay('2026-12-09', noon), '2026-12-09', 'A device a day ahead');
assert.equal(x.reminderDay('2026-12-11', noon), '2026-12-08', 'Too far off: the server day');
assert.equal(x.reminderDay('soon', noon), '2026-12-08');
assert.equal(x.reminderDay(null, noon), '2026-12-08');
assert.equal(x.localDay(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
const shown = (kind, useBy) => ({ kind, useBy, leftText: 'about 2 cases' });
assert.equal(
  x.reminderLine(shown('use_soon', '2026-12-09'), '2026-12-08'),
  'about 2 cases · use by tomorrow',
);
assert.equal(
  x.reminderLine(shown('use_soon', '2026-12-10'), '2026-12-08'),
  'about 2 cases · use by Thursday',
);
assert.equal(
  x.reminderLine(shown('expired', '2026-12-08'), '2026-12-08'),
  'about 2 cases · expired today',
);
assert.equal(
  x.reminderLine(shown('expired', '2026-12-07'), '2026-12-08'),
  'about 2 cases · expired yesterday',
);
assert.equal(
  x.reminderLine(shown('expired', '2026-12-01'), '2026-12-08'),
  'about 2 cases · expired Dec 1',
);
// The amount the waste form fills in, in the product's stock unit.
assert.equal(m.amountInUnit('24', 'count', m.curatedUnit('each')), '24');
assert.equal(m.amountInUnit('1500000000', 'volume', m.curatedUnit('L')), '1.5', '1.5 L');
assert.equal(m.amountInUnit('1000000000', 'volume', m.curatedUnit('fl_oz_us')), '33.81', 'Rounded');
const pump = m.customUnit({
  companyId: 'a',
  productId: 'syrup',
  id: 'pump',
  version: 1,
  label: 'pump',
  dimension: 'volume',
  numerator: '15',
  denominator: '2',
});
assert.equal(m.amountInUnit('30000000', 'volume', pump), '4', '30 mL at 7.5 mL a pump');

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
globalThis.expiryDb = db;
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
const setUp = async (id, extra, effectiveAt) => {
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
    effectiveAt,
  });
};
// Milk keeps for 7 days; cups don't expire. Counted in single items, 12 to a case.
await setUp('milk', { keepsForDays: 7 }, tick());
await setUp('cups', {}, tick());
const balance = (id) =>
  sql
    .prepare(
      "SELECT config_id,on_hand_minor,version FROM inventory_balances_exact WHERE company_id='a' AND product_id=?",
    )
    .get(id);
const clearances = () =>
  sql
    .prepare(
      "SELECT event_id,product_id,waste_event_id,recorded_by FROM inventory_delivery_clearances WHERE company_id='a' ORDER BY recorded_at",
    )
    .all()
    .map((row) => ({ ...row }));
const wastes = (id) =>
  sql
    .prepare(
      "SELECT count(*) n FROM inventory_events_exact WHERE company_id='a' AND product_id=? AND action='waste'",
    )
    .get(id).n;
const post = (handler, path, body) =>
  handler(
    new Request('https://app.local/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.local' },
      body: JSON.stringify({ companyId: 'a', ...body }),
    }),
  );
const receive = async (productId, amount, effectiveAt, useBy) => {
  const body = {
    action: 'movementExact',
    productId,
    operationId: crypto.randomUUID(),
    expectedVersion: balance(productId).version,
    movement: 'receive',
    amount,
    unitId: 'each',
    effectiveAt,
    note: '',
    ...(useBy ? { useBy } : {}),
  };
  const r = await post(m.inventory.POST, 'inventory', body);
  assert.equal(r.status, 200, await r.clone().text());
  return 'movement:' + body.operationId;
};
const as = (level) => {
  globalThis.expiryUser = { userId: 'u-' + level, email: level + '@example.test', level };
  globalThis.expiryRole = level;
};
as('manager');

// Two cases on Dec 1 (use by Dec 8), then 6 with the package's Dec 12 date.
const first = await receive('milk', '24', tick(), { date: '2026-12-08', printed: false });
const second = await receive('milk', '6', tick(), { date: '2026-12-12', printed: true });
await receive('cups', '24', tick());
assert.equal(balance('milk').on_hand_minor, '40');
const reminders = (today) => m.readExpiryReminders(db, 'a', today);
const STORED = [
  'inventory_events_exact',
  'inventory_balances_exact',
  'inventory_delivery_dates',
  'inventory_delivery_clearances',
];
const snapshot = () => STORED.map((t) => sql.prepare(`SELECT * FROM ${t}`).all().length);
const before = snapshot();
assert.deepEqual(await reminders('2026-12-05'), [], 'Nothing due yet');
let list = await reminders('2026-12-06');
assert.deepEqual(
  list.map((r) => [r.kind, r.eventId, r.useBy, r.leftText]),
  [['use_soon', first, '2026-12-08', '2 cases']],
  'Use soon from 2 days before',
);
list = await reminders('2026-12-08');
assert.equal(list.length, 1);
assert.deepEqual(list[0], {
  kind: 'expired',
  productId: 'milk',
  eventId: first,
  receivedAt: list[0].receivedAt,
  useBy: '2026-12-08',
  left: { dimension: 'count', minor: '24' },
  leftText: '2 cases',
  waste: {
    expectedVersion: balance('milk').version,
    unitId: 'each',
    unitLabel: 'each',
    amount: '24',
  },
});
list = await reminders('2026-12-10');
assert.deepEqual(
  list.map((r) => [r.kind, r.useBy]),
  [
    ['expired', '2026-12-08'],
    ['use_soon', '2026-12-12'],
  ],
  'Expired first',
);
assert.deepEqual(snapshot(), before, 'Reading reminders changes nothing');
assert.deepEqual(await m.readExpiryReminders(db, 'b', '2026-12-10'), [], 'Another café sees none');

// Using stock shrinks the oldest delivery first: 20 used leaves 6 + 14.
const wasteBody = (amount, extra = {}) => ({
  productId: 'milk',
  operationId: crypto.randomUUID(),
  expectedVersion: balance('milk').version,
  amount,
  unitId: 'each',
  effectiveAt: new Date(Date.now() - 60_000).toISOString(),
  reason: 'spoiled',
  note: '',
  ...extra,
});
let r = await post(m.waste.POST, 'waste', wasteBody('20', { reason: 'spilled' }));
assert.equal(r.status, 200, await r.clone().text());
list = await reminders('2026-12-08');
assert.deepEqual(
  list.map((r) => [r.eventId, r.left.minor, r.leftText, r.waste.amount]),
  [[first, '14', '1¼ cases', '14']],
);

// --- Recording it as waste, with the amount changed to the 10 actually found.
const fromReminder = wasteBody('10', { clears: first });
r = await post(m.waste.POST, 'waste', fromReminder);
assert.equal(r.status, 200, await r.clone().text());
assert.equal(balance('milk').on_hand_minor, '10');
assert.deepEqual(clearances(), [
  {
    event_id: first,
    product_id: 'milk',
    waste_event_id: 'movement:' + fromReminder.operationId,
    recorded_by: 'u-manager', // waste keeps the account, as before
  },
]);
assert.deepEqual(await reminders('2026-12-08'), [], 'Cleared: its reminder is gone');
assert.deepEqual(
  (await reminders('2026-12-10')).map((r) => [r.eventId, r.left.minor]),
  [[second, '6']],
  'The newer delivery keeps its own reminder',
);
// Sending it again (an uncertain retry) records nothing more.
r = await post(m.waste.POST, 'waste', fromReminder);
assert.equal(r.status, 200, await r.clone().text());
assert.equal(balance('milk').on_hand_minor, '10');
assert.equal(clearances().length, 1);
// The same entry for a different delivery is refused.
r = await post(m.waste.POST, 'waste', { ...fromReminder, clears: second });
assert.equal(r.status, 409);
assert.equal((await r.json()).code, 'operation_conflict');
assert.equal(clearances().length, 1);

// --- Refusals save nothing.
const refused = async (body, status, pattern) => {
  const wasted = wastes('milk') + wastes('cups');
  const res = await post(m.waste.POST, 'waste', body);
  assert.equal(res.status, status, await res.clone().text());
  assert.match((await res.json()).error, pattern);
  assert.equal(wastes('milk') + wastes('cups'), wasted, 'No waste saved');
  assert.equal(clearances().length, 1, 'No delivery cleared');
};
await refused(wasteBody('1', { clears: first }), 409, /already recorded as waste/);
const cupsDelivery = sql
  .prepare("SELECT id FROM inventory_events_exact WHERE product_id='cups' AND action='receive'")
  .get().id;
await refused(
  {
    ...wasteBody('1', { clears: cupsDelivery }),
    productId: 'cups',
    expectedVersion: balance('cups').version,
  },
  400,
  /no use-by date/,
);
await refused(
  {
    ...wasteBody('1', { clears: second }),
    productId: 'cups',
    expectedVersion: balance('cups').version,
  },
  400,
  /no use-by date/,
);
await refused(
  wasteBody('1', { clears: second, expectedVersion: balance('milk').version - 1 }),
  409,
  /./,
);
await refused(wasteBody('11', { clears: second }), 400, /exceeds/);
await refused({ ...wasteBody('1'), clears: 'x'.repeat(251) }, 400, /./);

// The rest of the save fails: the delivery isn't cleared either.
const clearing = (expectedVersion) => ({
  companyId: 'a',
  productId: 'milk',
  operationId: crypto.randomUUID(),
  expectedVersion,
  actor: 'u-manager',
  deliveryEventId: second,
});
await assert.rejects(
  m.withClearance(db, clearing(balance('milk').version), (extra) =>
    db.batch([
      ...extra,
      db.prepare(
        "INSERT INTO inventory_delivery_dates VALUES('a','x','milk','bad','calculated',7,'t','t')",
      ),
    ]),
  ),
);
assert.equal(clearances().length, 1, 'Rolled back with the waste');
// Stock moved on since the reminder loaded: nothing is cleared, and the save says so.
await assert.rejects(
  m.withClearance(db, clearing(balance('milk').version - 1), (extra) => db.batch(extra)),
  (error) => error.code === 'operation_conflict',
);
assert.equal(clearances().length, 1);

// --- Who can do it: recording waste keeps its permission (every level); other cafés can't.
as('employee');
const staff = wasteBody('6', { clears: second });
r = await post(m.waste.POST, 'waste', staff);
assert.equal(r.status, 200, await r.clone().text());
assert.equal(clearances().length, 2);
assert.equal(clearances()[1].recorded_by, 'u-employee');
assert.deepEqual(await reminders('2026-12-12'), []);
as('manager');
const third = await receive('milk', '12', tick(), { date: '2026-12-09', printed: false });
// A count that shows less stock reduces what's left: 4 older + 12 new, counted at 5.
assert.deepEqual(
  (await reminders('2026-12-08')).map((r) => [r.kind, r.eventId, r.left.minor]),
  [['use_soon', third, '12']],
);
await stock.recordCount({
  companyId: 'a',
  productId: 'milk',
  operationId: crypto.randomUUID(),
  expectedVersion: balance('milk').version,
  actor: 'u-manager',
  amount: '5',
  unitId: 'each',
  effectiveAt: new Date(Date.now() - 30_000).toISOString(),
  note: 'Recount',
});
assert.deepEqual(
  (await reminders('2026-12-08')).map((r) => [r.eventId, r.left.minor, r.waste.amount]),
  [[third, '5', '5']],
  'Counted down: what is left of the delivery shrinks',
);
r = await post(m.waste.POST, 'waste', { ...wasteBody('1', { clears: third }), companyId: 'b' });
assert.equal(r.status, 403);
globalThis.expiryUser = null;
r = await post(m.waste.POST, 'waste', wasteBody('1', { clears: third }));
assert.equal(r.status, 401);
as('manager');
assert.equal(clearances().length, 2, 'Nothing cleared by refused requests');

// --- Kept as recorded.
assert.throws(
  () => sql.prepare("UPDATE inventory_delivery_clearances SET waste_event_id='x'").run(),
  /kept as recorded/,
);
assert.throws(
  () => sql.prepare('DELETE FROM inventory_delivery_clearances').run(),
  /kept as recorded/,
);

// --- In the Alerts list, for the device's day: managers and the owner only.
// Cream (keeps 7 days) was delivered 7 days ago, so it expires today, whatever today is.
const day = 86_400_000;
await setUp('cream', { keepsForDays: 7 }, new Date(Date.now() - 10 * day).toISOString());
const delivered = new Date(Date.now() - 7 * day).toISOString();
const cream = await receive('cream', '12', delivered, {
  date: m.dates.addDays(delivered.slice(0, 10), 7),
  printed: false,
});
const today = new Date().toISOString().slice(0, 10);
const get = (company = 'a', day = today) =>
  m.alerts.GET(
    new Request(`https://app.local/api/inventory/alerts?companyId=${company}&today=${day}`, {
      headers: { Origin: 'https://app.local' },
    }),
  );
r = await get();
assert.equal(r.status, 200, await r.clone().text());
let body = await r.json();
assert.ok(Date.parse(body.serverNow) > 0, 'The server clock, for the waste time');
// Milk's reminders depend on the real date here, so only cream is checked.
const creamOnly = (list) => list.filter((e) => e.productId === 'cream');
assert.deepEqual(
  creamOnly(body.expiry).map((e) => [e.kind, e.productId, e.eventId]),
  [['expired', 'cream', cream]],
);
assert.ok(!JSON.stringify(body.expiry).match(/price|cost|2400/), 'No prices or costs');
r = await get('a', m.dates.addDays(today, -1));
assert.deepEqual(
  creamOnly((await r.json()).expiry).map((e) => e.kind),
  ['use_soon'],
  'A device still on yesterday sees “use soon”',
);
as('owner');
assert.equal((await get()).status, 200);
as('employee');
assert.equal((await get()).status, 403, 'Staff get the tablet list later (R3d)');
as('manager');
assert.equal((await get('b')).status, 403, 'Another café');
globalThis.expiryUser = null;
assert.equal((await get()).status, 401);

// --- R3d: "Use first / Throw out" on the tablet: every level reads the same list.
const tabletList = (company = 'a', day = today) =>
  m.expiry.GET(
    new Request(`https://app.local/api/inventory/expiry?companyId=${company}&today=${day}`, {
      headers: { Origin: 'https://app.local' },
    }),
  );
as('manager');
const forManagers = creamOnly((await (await get()).json()).expiry);
for (const level of ['employee', 'manager', 'owner']) {
  as(level);
  r = await tabletList();
  assert.equal(r.status, 200, `${level}: ${await r.clone().text()}`);
  body = await r.json();
  assert.ok(Date.parse(body.serverNow) > 0);
  assert.deepEqual(creamOnly(body.reminders), forManagers, `${level} sees what Alerts show`);
  assert.doesNotMatch(JSON.stringify(body), /price|cost|2400/i, 'No prices or costs');
}
as('employee');
assert.deepEqual(
  creamOnly((await (await tabletList('a', m.dates.addDays(today, -1))).json()).reminders).map(
    (e) => e.kind,
  ),
  ['use_soon'],
  'For the tablet’s own day',
);
// Staff throw it out from the tablet: the normal waste entry, which clears the delivery.
const tablet = creamOnly((await (await tabletList()).json()).reminders)[0];
r = await post(m.waste.POST, 'waste', {
  productId: 'cream',
  operationId: crypto.randomUUID(),
  expectedVersion: tablet.waste.expectedVersion,
  amount: tablet.waste.amount,
  unitId: tablet.waste.unitId,
  effectiveAt: new Date(Date.now() - 1_000).toISOString(),
  reason: 'spoiled',
  note: '',
  clears: tablet.eventId,
});
assert.equal(r.status, 200, await r.clone().text());
assert.deepEqual(creamOnly((await (await tabletList()).json()).reminders), [], 'Thrown out: gone');
assert.equal(
  balance('cream').on_hand_minor,
  '10',
  'The 12 delivered are gone; the opening 10 stay',
);
as('manager');
assert.equal((await tabletList('b')).status, 403, 'Another café');
globalThis.expiryUser = null;
assert.equal((await tabletList()).status, 401);
console.log('expiry reminders ok');
