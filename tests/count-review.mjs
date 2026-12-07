import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Café account step S5b (decision 0013): a Staff count saved after "Are you sure?" is flagged
// on the manager's Home; a manager keeps it or undoes it, and can undo any product's latest
// count. Undo is a correcting count: stock goes back to where it would be without the count,
// later movements still count, and the history keeps both.
const out = '.sites-runtime/count-review';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export { D1InventoryManagementService, InventoryManagementError } from '../../src/lib/d1-inventory-management';
export { keepCount, openCountFlags, undoCount } from '../../src/lib/d1-count-review';
export * as route from '../../src/app/api/inventory/count-review/route';`,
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
      name: 'review',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^@\/(db\/raw|lib\/(chatgpt-auth|company-access|exact-inventory-gate))$|^next\/headers$|^cloudflare:workers$/,
          },
          (a) => ({ path: a.path, namespace: 'review' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'review' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.reviewDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.reviewUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_u,company)=>company==="a"?{role:globalThis.reviewRole,memberRole:"owner"}:null'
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
globalThis.reviewDb = db;
sql.prepare("INSERT INTO companies(id,name,created) VALUES('a','a','now')").run();
// Counts happen before "now", so an undo (timed now) is always the latest event.
let clock = Date.now() - 86_400_000,
  real = false;
// After an undo, events follow the real clock: later than the undo, never in the future.
const tick = () => {
  if (real) {
    while (Date.now() <= clock);
    clock = Date.now();
  } else clock += 1000;
  return new Date(clock).toISOString();
};
const afterUndo = () => {
  real = true;
  clock = Date.now();
};
const stock = new m.D1InventoryManagementService(db);
for (const [id, opening] of [
  ['milk', '40'],
  ['oat', '10'],
]) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run('a', id, JSON.stringify({ id, name: id }));
  await stock.configure({
    companyId: 'a',
    actor: 'owner@example.test',
    productId: id,
    operationId: 'setup-' + id,
    stockUnit: { kind: 'curated', id: 'each' },
    purchaseUnitLabel: 'case',
    purchaseAmount: '12',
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
const legacyOnHand = (id) =>
  JSON.parse(
    sql.prepare("SELECT data FROM inventory WHERE company_id='a' AND product_id=?").get(id).data,
  ).onHand;
const reviewOf = (countId) =>
  sql
    .prepare("SELECT * FROM inventory_count_reviews WHERE company_id='a' AND count_id=?")
    .get(countId);
const count = async (productId, amount, farOff) => {
  const operationId = crypto.randomUUID();
  await stock.recordCount({
    companyId: 'a',
    productId,
    operationId,
    actor: 'cafe@example.test',
    expectedVersion: balance(productId).version,
    amount,
    unitId: 'each',
    effectiveAt: tick(),
    note: '',
    ...(farOff ? { farOff } : {}),
  });
  return { operationId, countId: 'count:' + operationId };
};
const receive = (productId, amount) =>
  stock.recordMovement({
    companyId: 'a',
    productId,
    operationId: crypto.randomUUID(),
    expectedVersion: balance(productId).version,
    actor: 'manager@example.test',
    action: 'receive',
    amount,
    unitId: 'each',
    effectiveAt: tick(),
    note: '',
  });
const code = (expected) => (error) =>
  error instanceof m.InventoryManagementError && error.code === expected;
const undo = (countId, operationId = crypto.randomUUID()) => {
  while (Date.now() <= clock); // an undo is timed now, after the last event
  return m.undoCount(db, { companyId: 'a', countId, operationId, actor: 'manager@example.test' });
};

// --- Flags: only a Staff count saved after "Are you sure?".
const close = await count('milk', '38', { confirmed: false });
assert.equal(reviewOf(close.countId), undefined, 'A close count is not flagged');
await assert.rejects(count('milk', '10', { confirmed: false }), code('far_off'));
assert.equal(sql.prepare('SELECT count(*) n FROM inventory_count_reviews').get().n, 0);
const far = await count('milk', '10', { confirmed: true });
assert.deepEqual(
  { ...reviewOf(far.countId) },
  {
    company_id: 'a',
    count_id: far.countId,
    product_id: 'milk',
    flagged: 1,
    status: 'open',
    undo_count_id: null,
    created_at: reviewOf(far.countId).created_at,
    reviewed_at: null,
    reviewed_by: null,
  },
);
// The name tapped for it shows with the flag.
sql
  .prepare(
    "INSERT INTO cafe_entry_names(company_id,operation_id,kind,staff_name_id,staff_name,skipped,level,created_at) VALUES('a',?,'count','n1','Maria',0,'staff',1)",
  )
  .run(far.operationId);
let flags = await m.openCountFlags(db, 'a');
assert.equal(flags.length, 1);
assert.deepEqual(
  { ...flags[0], countedAt: undefined },
  {
    countId: far.countId,
    productId: 'milk',
    counted: '10 each',
    expected: '38 each',
    countedAt: undefined,
    name: 'Maria',
    device: null,
    canUndo: true,
  },
);
// A manager's far-off count is not flagged.
const managerFar = await count('oat', '100');
assert.equal(reviewOf(managerFar.countId), undefined);

// --- "Looks right": the flag clears and the count stays; saying it twice is fine.
assert.deepEqual(
  await m.keepCount(db, { companyId: 'a', countId: far.countId, actor: 'manager@example.test' }),
  { status: 'kept' },
);
assert.equal(reviewOf(far.countId).status, 'kept');
assert.equal(reviewOf(far.countId).reviewed_by, 'manager@example.test');
assert.deepEqual(await m.openCountFlags(db, 'a'), []);
await m.keepCount(db, { companyId: 'a', countId: far.countId, actor: 'manager@example.test' });
assert.equal(balance('milk').on_hand_minor, '10');
await assert.rejects(
  m.keepCount(db, { companyId: 'a', countId: 'count:nothing', actor: 'x' }),
  code('not_found'),
);

// --- Undo after a delivery: the count's change comes off, the delivery still counts.
await receive('milk', '5');
assert.equal(balance('milk').on_hand_minor, '15');
const undoOp = crypto.randomUUID();
assert.deepEqual(await undo(far.countId, undoOp), {
  status: 'undone',
  undoCountId: 'count:' + undoOp,
});
afterUndo();
assert.equal(balance('milk').on_hand_minor, '43', '15 on hand + the 28 the count took off');
assert.equal(legacyOnHand('milk'), 43, 'The older stock record agrees');
assert.equal(reviewOf(far.countId).status, 'undone', 'A kept count can still be undone');
assert.equal(reviewOf(far.countId).undo_count_id, 'count:' + undoOp);
// The history keeps both counts; the undo says what it undoes.
let view = await stock.read('a');
const history = (id) => view.reconciliations.find((r) => r.id === id);
assert.ok(history(far.countId), 'The undone count stays in the history');
assert.deepEqual(history(far.countId).review, { flagged: true, status: 'undone' });
assert.equal(history(far.countId).canUndo, false);
assert.equal(history('count:' + undoOp).note, 'Undoes the count of 10 each');
assert.equal(history('count:' + undoOp).canUndo, true, 'The undo is now the latest count');
assert.equal(history(close.countId).canUndo, false, 'Older counts were replaced');
// Resending the same undo is the same undo; a different undo of the same count is refused.
assert.equal((await undo(far.countId, undoOp)).status, 'undone');
assert.equal(balance('milk').on_hand_minor, '43');
await assert.rejects(undo(far.countId), code('already_undone'));
await assert.rejects(
  m.keepCount(db, { companyId: 'a', countId: far.countId, actor: 'x' }),
  code('already_undone'),
);
// Older counts and opening counts can't be undone.
await assert.rejects(undo(close.countId), code('not_latest'));
const opening = view.reconciliations.find((r) => r.productId === 'oat' && r.opening);
await count('oat', '100'); // makes the opening count old as well
await assert.rejects(undo(opening.id), code('cannot_undo'));
// Undoing that would leave less than none is refused (oat: 100 counted from 100, then a
// count up to 150, 140 used, so undoing the +50 would leave -40).
const up = await count('oat', '150');
await stock.recordMovement({
  companyId: 'a',
  productId: 'oat',
  operationId: crypto.randomUUID(),
  expectedVersion: balance('oat').version,
  actor: 'manager@example.test',
  action: 'use',
  amount: '140',
  unitId: 'each',
  effectiveAt: tick(),
  note: '',
});
await assert.rejects(undo(up.countId), code('cannot_undo'));
assert.equal(balance('oat').on_hand_minor, '10', 'Nothing changed');
// Undoing an unflagged count records it as undone too.
const plain = await count('oat', '12');
await undo(plain.countId);
afterUndo();
assert.equal(balance('oat').on_hand_minor, '10');
assert.equal(reviewOf(plain.countId).flagged, 0);
assert.equal(reviewOf(plain.countId).status, 'undone');

// --- The database keeps reviews: they only move forward and are never deleted.
assert.throws(
  () =>
    sql
      .prepare("UPDATE inventory_count_reviews SET status='kept' WHERE count_id=?")
      .run(far.countId),
  /only move forward/,
);
assert.throws(
  () => sql.prepare('DELETE FROM inventory_count_reviews WHERE count_id=?').run(far.countId),
  /are kept/,
);

// --- The route: managers and the owner only.
const call = (method, body, query = 'companyId=a') =>
  method === 'GET'
    ? m.route.GET(new Request('https://app.local/api/inventory/count-review?' + query))
    : m.route.POST(
        new Request('https://app.local/api/inventory/count-review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://app.local' },
          body: JSON.stringify(body),
        }),
      );
const flagged = await count('milk', '5', { confirmed: true });
globalThis.reviewUser = null;
assert.equal((await call('GET')).status, 401);
globalThis.reviewUser = { userId: 'u', email: 'cafe@example.test', level: 'staff' };
globalThis.reviewRole = 'employee';
assert.equal((await call('GET')).status, 403, 'Staff do not see flags');
assert.equal(
  (await call('POST', { action: 'keep', companyId: 'a', countId: flagged.countId })).status,
  403,
  'Staff cannot keep',
);
assert.equal(
  (
    await call('POST', {
      action: 'undo',
      companyId: 'a',
      countId: flagged.countId,
      operationId: crypto.randomUUID(),
    })
  ).status,
  403,
  'Staff cannot undo',
);
globalThis.reviewRole = 'manager';
assert.equal((await call('GET', null, 'companyId=b')).status, 403, 'Another café');
let r = await call('GET');
assert.equal(r.status, 200);
flags = (await r.json()).flags;
assert.deepEqual(
  flags.map((f) => [f.countId, f.counted, f.expected]),
  [[flagged.countId, '5 each', '43 each']],
);
while (Date.now() <= clock);
r = await call('POST', {
  action: 'undo',
  companyId: 'a',
  countId: flagged.countId,
  operationId: crypto.randomUUID(),
});
assert.equal(r.status, 200);
afterUndo();
assert.equal(balance('milk').on_hand_minor, '43');
r = await call('POST', {
  action: 'undo',
  companyId: 'a',
  countId: flagged.countId,
  operationId: crypto.randomUUID(),
});
assert.equal(r.status, 409);
assert.equal((await r.json()).code, 'already_undone');
assert.equal((await call('POST', { action: 'keep', companyId: 'a' })).status, 400);
assert.deepEqual(await m.openCountFlags(db, 'a'), []);
assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
console.log(
  'PASS: count review: far-off Staff counts are flagged, kept or undone; any latest count undoes with a correction that keeps history; managers only.',
);
