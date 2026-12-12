import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

// A café menu must stay within D1's 1,000 queries per request: loading stock
// and saving a shared option set used to make a query per recipe and option
// version, which failed (503) once a menu had a few dozen items and edits.
mkdirSync('.sites-runtime/option-set-query-limit', { recursive: true });
await build({
  entryPoints: ['src/lib/d1-recipe-option-sets.ts', 'src/lib/d1-inventory-management.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: '.sites-runtime/option-set-query-limit',
});
const out = '../.sites-runtime/option-set-query-limit/';
const { D1RecipeOptionSets } = await import(out + 'd1-recipe-option-sets.js');
const { D1InventoryManagementService } = await import(out + 'd1-inventory-management.js');

// Local D1 stand-in enforcing Cloudflare's 100 bound parameters per statement and
// 1,000 queries per Worker request (a batch counts once).
class Statement {
  constructor(database, query, values = []) {
    this.database = database;
    this.query = query;
    this.values = values;
  }

  bind(...values) {
    if (values.length > 100) throw new Error('D1 maximum bound parameters exceeded');
    return new Statement(this.database, this.query, values);
  }

  async first() {
    this.database.count();
    return this.database.sql.prepare(this.query).get(...this.values) ?? null;
  }

  async all() {
    this.database.count();
    return { success: true, results: this.database.sql.prepare(this.query).all(...this.values) };
  }

  runSync() {
    const statement = this.database.sql.prepare(this.query);
    if (/^\s*SELECT\b/i.test(this.query))
      return { success: true, results: statement.all(...this.values), meta: { changes: 0 } };
    const result = statement.run(...this.values);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  }

  async run() {
    this.database.count();
    return this.runSync();
  }
}

class Database {
  constructor(sql) {
    this.sql = sql;
    this.queries = 0;
  }

  prepare(query) {
    return new Statement(this, query);
  }

  count() {
    if (++this.queries > 1000) throw new Error('Too many API requests by single Worker invocation');
  }

  /** Starts a new Worker request: the query budget resets. */
  request() {
    this.queries = 0;
  }

  async batch(statements) {
    this.count();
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
const now = '2026-04-01T00:00:00.000Z';
const clock = { now: () => new Date(now) };
sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run('a', 'a', now);
const db = new Database(sql),
  stock = new D1InventoryManagementService(db, { clock }),
  options = new D1RecipeOptionSets(db, { clock }),
  actor = 'manager',
  companyId = 'a';
const milks = ['whole', 'oat', 'almond', 'soy'],
  syrups = ['vanilla', 'caramel', 'hazelnut', 'mocha'];
for (const id of ['beans', ...milks, ...syrups]) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run(companyId, id, JSON.stringify({ id, name: id }));
  await stock.configure({
    companyId,
    actor,
    productId: id,
    operationId: 'stock-' + id,
    stockUnit: { kind: 'curated', id: id === 'beans' ? 'g' : 'mL' },
    purchaseUnitLabel: 'pack',
    purchaseAmount: '1',
    openingAmount: '10000',
    effectiveAt: '2026-01-01T00:00:00Z',
  });
}

const ITEMS = 20;
const items = Array.from({ length: ITEMS }, (_, i) => 'drink-' + String(i).padStart(2, '0'));
for (const recipeId of items) {
  db.request();
  await stock.saveRecipeDraft({
    companyId,
    actor,
    recipeId,
    draftId: recipeId + '-v1',
    name: recipeId,
    ingredients: [{ productId: 'beans', amount: '18', unitId: 'g' }],
  });
  await stock.activateRecipe({
    companyId,
    actor,
    recipeId,
    versionId: recipeId + '-v1',
    expectedActiveVersionId: null,
  });
}
const set = (setId, kind, products, amount, revision, operationId) => ({
  companyId,
  actor,
  operationId,
  setId,
  expectedRevision: revision,
  name: setId,
  kind,
  choices: products.map((p) => ({
    id: p,
    name: p,
    changes: [{ productId: p, amount, unitId: 'mL' }],
  })),
});
db.request();
await options.saveSet(set('milk', 'one', milks, '240', 0, 'milk-1'));
db.request();
await options.saveSet(set('syrup', 'addons', syrups, '15', 0, 'syrup-1'));
for (const recipeId of items) {
  db.request();
  await options.attach({
    companyId,
    actor,
    recipeId,
    links: [
      { setId: 'milk', overrides: {} },
      { setId: 'syrup', overrides: {} },
    ],
  });
}

// Loading stock costs the same handful of queries however many versions exist.
const readCost = async () => {
  db.request();
  const view = await stock.read(companyId);
  return { queries: db.queries, view };
};
const first = await readCost();
assert.equal(first.view.recipes.filter((r) => r.status === 'active').length, ITEMS);
assert.equal(first.view.modifiers.filter((m) => m.status === 'active').length, ITEMS * 8);
assert.ok(first.queries < 30, `stock read used ${first.queries} queries`);

// Changing a milk amount: one request updates a few items, then each pending
// item is updated in its own request, as the screen does.
const edits = [];
for (let round = 2; round <= 4; round++) {
  db.request();
  const saved = await options.saveSet(
    set('milk', 'one', milks, String(230 + round), round - 1, 'milk-' + round),
  );
  edits.push(db.queries);
  const applied = saved.applied.filter((a) => a.status === 'applied').map((a) => a.recipeId);
  const pending = saved.applied.filter((a) => a.status === 'pending').map((a) => a.recipeId);
  assert.deepEqual(applied, items.slice(0, 4), 'the first items update in the save request');
  assert.deepEqual(pending, items.slice(4), 'the rest are left for the screen');
  for (const recipeId of pending) {
    db.request();
    const result = await options.apply(companyId, recipeId, actor, true);
    assert.equal(result.status, 'applied', recipeId);
    assert.ok(db.queries < 300, `one item update used ${db.queries} queries`);
  }
}
assert.ok(Math.max(...edits) < 1000, `option save used ${Math.max(...edits)} queries`);
const links = (await options.list(companyId)).links.filter((l) => l.setId === 'milk');
assert.equal(links.length, ITEMS);
assert.ok(
  links.every((l) => l.appliedRevision === 4),
  'every item carries the latest milk',
);

// Version history grew (3 edits x 20 items x 8 options); the read cost did not.
const later = await readCost();
assert.ok(later.view.modifiers.length >= ITEMS * 8 * 4);
assert.equal(later.queries, first.queries, 'stock read cost does not grow with history');
const oat = later.view.modifiers.find(
  (m) => m.recipeId === 'drink-07' && m.modifierId === 'opt-milk-oat' && m.status === 'active',
);
assert.equal(oat.deltas[0].amount, '234', "grouped reads keep each version's own amounts");
const older = later.view.modifiers.find(
  (m) => m.recipeId === 'drink-07' && m.modifierId === 'opt-milk-oat' && m.version === 1,
);
assert.equal(older.deltas[0].amount, '240', 'old versions keep their own amounts');

// Removing a set follows the same cap.
db.request();
const removed = await options.removeSet({ companyId, actor, setId: 'syrup', expectedRevision: 1 });
assert.ok(db.queries < 1000, `set removal used ${db.queries} queries`);
assert.equal(removed.applied.filter((a) => a.status === 'applied').length, 4);
assert.equal(removed.applied.filter((a) => a.status === 'pending').length, ITEMS - 4);
for (const { recipeId } of removed.applied.filter((a) => a.status === 'pending')) {
  db.request();
  assert.equal((await options.apply(companyId, recipeId, actor, true)).status, 'applied');
}
const final = await readCost();
assert.ok(
  !final.view.modifiers.some((m) => m.status === 'active' && m.modifierId.startsWith('opt-syrup-')),
  "no item keeps a removed set's choices",
);
console.log(
  `PASS: option sets within D1's query limit: stock read ${first.queries} queries (unchanged by history), option save at most ${Math.max(...edits)}, each item update under 300, removal capped.`,
);
