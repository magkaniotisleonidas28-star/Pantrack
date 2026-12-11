import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Removing a product hides it and keeps every record that points at it. A product that a
// current recipe, recipe option or option set uses cannot be removed; a removed product
// cannot enter a recipe, an option set, an order, an edit, or the lists people pick from.
mkdirSync('.sites-runtime/product-removal', { recursive: true });
writeFileSync(
  '.sites-runtime/product-removal/entry.ts',
  `export * from '../../src/lib/product-removal';
export { publishRecipe } from '../../src/lib/d1-recipe-publisher';
export { D1RecipeOptionSets } from '../../src/lib/d1-recipe-option-sets';
export { D1InventoryManagementService, InventoryManagementError } from '../../src/lib/d1-inventory-management';
export { D1RunOutReports, } from '../../src/lib/d1-run-out-reports';
export { RunOutError } from '../../src/lib/run-out-contract';
export { D1WasteService } from '../../src/lib/d1-waste';
export { samples } from '../../src/lib/pantry';
export { GET, POST } from '../../src/app/api/workspace/route';`,
);
await build({
  entryPoints: ['.sites-runtime/product-removal/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/product-removal/bundle.mjs',
  external: ['cloudflare:workers'],
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve(
          { filter: /^@\/(db\/raw|lib\/(chatgpt-auth|company-access|auth))$/ },
          (args) => ({
            path: args.path,
            namespace: 'fixture',
          }),
        );
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents: path.endsWith('db/raw')
            ? 'export const database=()=>globalThis.removalDb'
            : path.endsWith('chatgpt-auth')
              ? 'export const getChatGPTUser=async()=>globalThis.removalUser'
              : path.endsWith('company-access')
                ? 'export const companyAccess=async(_user,company)=>company==="a"&&globalThis.removalRole?{role:globalThis.removalRole}:null'
                : 'export const audit=()=>({run:async()=>{}});export const csrf=()=>true',
        }));
      },
    },
  ],
});
const m = await import('../.sites-runtime/product-removal/bundle.mjs');

class Statement {
  constructor(database, query, values = []) {
    Object.assign(this, { database, query, values });
  }
  bind(...values) {
    if (values.length > 100) throw new Error('D1 maximum bound parameters exceeded');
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
class Database {
  constructor(sql) {
    this.sql = sql;
    this.beforeBatch = null;
  }
  prepare(query) {
    return new Statement(this.sql, query);
  }
  async batch(statements) {
    // Lets a test act as another request that lands just before this batch.
    const hook = this.beforeBatch;
    this.beforeBatch = null;
    if (hook) await hook();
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
const now = '2026-04-01T08:00:00.000Z';
const clock = { now: () => new Date(now) };
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, now);
const db = new Database(sql),
  stock = new m.D1InventoryManagementService(db, { clock }),
  options = new m.D1RecipeOptionSets(db, { clock }),
  reports = new m.D1RunOutReports(db, { clock }),
  companyId = 'a',
  actor = 'u-owner';
const product = (id, extra = {}) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  supplier: 'Northline Dairy',
  sku: 'SKU-' + id,
  pack: 'case',
  unit: 'case',
  price: 1000,
  category: 'Dairy',
  url: '',
  sample: false,
  ...extra,
});
const addProduct = (company, id, extra) =>
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run(company, id, JSON.stringify(product(id, extra)));
for (const [id, unit] of [
  ['beans', 'g'],
  ['milk', 'mL'],
  ['oat', 'mL'],
  ['vanilla', 'mL'],
  ['cups', 'each'],
]) {
  addProduct(companyId, id);
  await stock.configure({
    companyId,
    actor,
    productId: id,
    operationId: 'stock-' + id,
    stockUnit: { kind: 'curated', id: unit },
    purchaseUnitLabel: 'pack',
    purchaseAmount: '1',
    openingAmount: '1000',
    effectiveAt: '2026-01-01T00:00:00Z',
  });
}
addProduct('b', 'cups');
for (const sample of m.samples)
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run(companyId, sample.id, JSON.stringify(sample));
const data = (company, id) =>
  JSON.parse(
    sql.prepare('SELECT data FROM products WHERE owner=? AND id=?').get(company, id)?.data ??
      'null',
  );
const publish = (recipeId, ingredients, modifiers = [], expectedActiveVersionId = null, n = 1) =>
  m.publishRecipe(
    db,
    {
      companyId,
      actor,
      operationId: `publish-${recipeId}-${n}`,
      recipeId,
      versionId: `${recipeId}-v${n}`,
      name: recipeId[0].toUpperCase() + recipeId.slice(1),
      expectedActiveVersionId,
      expectedModifiers: {},
      ingredients,
      choices: [],
      modifiers,
    },
    now,
  );

// --- A product nothing uses is hidden, keeps its record, and comes back on restore.
assert.deepEqual(await m.removeProduct(db, { companyId, productId: 'cups', actor, now }), {
  status: 'removed',
});
assert.equal(data(companyId, 'cups').removedAt, now);
assert.equal(data(companyId, 'cups').removedBy, actor);
assert.equal(data(companyId, 'cups').name, 'Cups', 'The record keeps every detail');
assert.equal(data('b', 'cups').removedAt, undefined, 'Another café’s product is untouched');
assert.ok(
  sql
    .prepare("SELECT 1 FROM inventory_balances_exact WHERE company_id='a' AND product_id='cups'")
    .get(),
  'Stock history stays',
);
assert.deepEqual(await m.removeProduct(db, { companyId, productId: 'cups', actor, now }), {
  status: 'removed',
});
assert.equal(
  (await m.removeProduct(db, { companyId: 'b', productId: 'milk', actor, now })).status,
  'not_found',
  'A product id from another café is not found',
);
assert.equal(await m.restoreProduct(db, { companyId, productId: 'cups' }), 'restored');
assert.equal(data(companyId, 'cups').removedAt, undefined);
assert.equal(await m.restoreProduct(db, { companyId: 'b', productId: 'milk' }), 'not_found');

// --- A current recipe, a recipe option, or an option set keeps a product.
await publish(
  'latte',
  [{ productId: 'beans', amount: '18', unitId: 'g' }],
  [
    {
      modifierId: 'vanilla-shot',
      versionId: 'vanilla-1',
      name: 'Vanilla',
      deltas: [{ productId: 'vanilla', amount: '15', unitId: 'mL', signed: false }],
    },
  ],
);
await options.saveSet({
  companyId,
  actor,
  operationId: 'milk-set-1',
  setId: 'milk-set',
  expectedRevision: 0,
  name: 'Milk',
  kind: 'one',
  choices: [
    { id: 'whole', name: 'Whole', changes: [{ productId: 'milk', amount: '200', unitId: 'mL' }] },
    { id: 'oat', name: 'Oat', changes: [{ productId: 'oat', amount: '200', unitId: 'mL' }] },
  ],
});
assert.deepEqual(await m.removeProduct(db, { companyId, productId: 'beans', actor, now }), {
  status: 'in_use',
  usedBy: ['Latte'],
});
assert.deepEqual(await m.removeProduct(db, { companyId, productId: 'vanilla', actor, now }), {
  status: 'in_use',
  usedBy: ['Latte'],
});
assert.deepEqual(await m.removeProduct(db, { companyId, productId: 'oat', actor, now }), {
  status: 'in_use',
  usedBy: ['Milk (option set)'],
});
for (const id of ['beans', 'vanilla', 'oat'])
  assert.equal(data(companyId, id).removedAt, undefined, id + ' stays');
assert.deepEqual(await m.productUses(db, companyId, 'cups'), []);

// --- An archived recipe is history: it no longer keeps its products, modifiers included.
await stock.archiveRecipe({ companyId, recipeId: 'latte', versionId: 'latte-v1', actor });
assert.equal(
  sql
    .prepare(
      "SELECT status FROM recipe_modifier_versions WHERE company_id='a' AND recipe_id='latte'",
    )
    .get().status,
  'active',
  'Archiving a recipe leaves its modifier versions as they were',
);
assert.equal(
  (await m.removeProduct(db, { companyId, productId: 'beans', actor, now })).status,
  'removed',
);
assert.equal(
  (await m.removeProduct(db, { companyId, productId: 'vanilla', actor, now })).status,
  'removed',
);
const milkSet = (await options.list(companyId)).sets.find((set) => set.id === 'milk-set');
await options.removeSet({
  companyId,
  actor,
  setId: 'milk-set',
  expectedRevision: milkSet.revision,
});
assert.equal(
  (await m.removeProduct(db, { companyId, productId: 'oat', actor, now })).status,
  'removed',
);

// --- A removed product cannot enter a recipe or an option set.
await assert.rejects(
  publish('mocha', [{ productId: 'beans', amount: '18', unitId: 'g' }]),
  (error) =>
    error instanceof m.InventoryManagementError &&
    error.code === 'invalid_recipe' &&
    /Beans was removed/.test(error.message),
);
await assert.rejects(
  options.saveSet({
    companyId,
    actor,
    operationId: 'oat-set-1',
    setId: 'oat-set',
    expectedRevision: 0,
    name: 'Oat only',
    kind: 'addons',
    choices: [
      { id: 'oat', name: 'Oat', changes: [{ productId: 'oat', amount: '20', unitId: 'mL' }] },
    ],
  }),
  /Oat was removed/,
);
assert.equal(
  sql
    .prepare("SELECT count(*) n FROM recipe_versions WHERE company_id='a' AND recipe_id='mocha'")
    .get().n,
  0,
);

// --- A removal that lands while a recipe is being saved stops the save; nothing half-saved.
db.beforeBatch = async () => {
  const removed = await m.removeProduct(db, { companyId, productId: 'milk', actor, now });
  assert.equal(removed.status, 'removed', 'The removal lands first');
};
await assert.rejects(
  publish('flat-white', [{ productId: 'milk', amount: '150', unitId: 'mL' }]),
  (error) => error instanceof m.InventoryManagementError && error.code === 'concurrent_update',
);
assert.equal(
  sql
    .prepare(
      "SELECT count(*) n FROM recipe_versions WHERE company_id='a' AND recipe_id='flat-white'",
    )
    .get().n,
  0,
  'The recipe was not saved with a removed product',
);
await m.restoreProduct(db, { companyId, productId: 'milk' });
await publish('flat-white', [{ productId: 'milk', amount: '150', unitId: 'mL' }], [], null, 2);
assert.deepEqual(await m.productUses(db, companyId, 'milk'), ['Flat-white']);

// --- Removed products leave the lists people pick from.
assert.deepEqual(await reports.stocked(companyId), ['cups', 'milk']);
await assert.rejects(
  reports.report(
    { companyId, operationId: crypto.randomUUID(), productId: 'beans', note: '' },
    { userId: 'u-sam', email: 'sam@example.test' },
  ),
  (error) => error instanceof m.RunOutError && error.code === 'no_stock',
);
const waste = await new m.D1WasteService(db).options(companyId);
assert.deepEqual(
  waste.items.map((item) => item.productId).sort(),
  ['cups', 'milk'],
  'Waste only offers products that are still listed',
);

// --- Sample products: those nothing uses are removed together; a used one is reported.
sql.prepare("INSERT INTO recipes(company_id,id,data) VALUES('a','legacy-cocoa',?)").run(
  JSON.stringify({
    id: 'legacy-cocoa',
    name: 'Cocoa',
    ingredients: [{ productId: 'sample-7', quantity: 1, unit: 'g' }],
  }),
);
const sampleResult = await m.removeSampleProducts(db, { companyId, actor, now });
assert.equal(sampleResult.removed, 11);
assert.deepEqual(sampleResult.kept, [{ name: 'Granulated sugar', usedBy: ['Cocoa'] }]);
assert.equal(data(companyId, 'sample-0').removedAt, now);
assert.equal(data(companyId, 'sample-7').removedAt, undefined);
assert.deepEqual(await m.removeSampleProducts(db, { companyId, actor, now }), {
  removed: 0,
  kept: [{ name: 'Granulated sugar', usedBy: ['Cocoa'] }],
});
sql.prepare("DELETE FROM recipes WHERE company_id='a' AND id='legacy-cocoa'").run();

// --- Route: sign-in, café, role, and what each action does.
globalThis.removalDb = db;
const post = (body) =>
  m.POST(
    new Request('https://app.local/api/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
const get = (company) => m.GET(new Request('https://app.local/api/workspace?companyId=' + company));
const removeCups = { companyId, action: 'removeProduct', id: 'cups' };
globalThis.removalUser = null;
assert.equal((await post(removeCups)).status, 401, 'Signed out');
globalThis.removalUser = { userId: 'u-max', email: 'max@example.test' };
globalThis.removalRole = 'employee';
assert.equal((await post(removeCups)).status, 403, 'Staff cannot remove products');
assert.equal((await post({ ...removeCups, action: 'restoreProduct', id: 'beans' })).status, 403);
assert.equal((await post({ companyId, action: 'removeSamples' })).status, 403);
let staffView = await (await get(companyId)).json();
assert.ok(
  staffView.products.every((p) => !p.removedAt),
  'Staff only see listed products',
);
assert.deepEqual(staffView.removedProducts, [], 'Staff never get the removed list');
globalThis.removalRole = 'manager';
assert.equal((await post({ ...removeCups, companyId: 'b' })).status, 403, 'Another café');
assert.equal(data(companyId, 'cups').removedAt, undefined);
let response = await post(removeCups);
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { removedProductId: 'cups' });
assert.ok(data(companyId, 'cups').removedAt, 'A manager can remove a product');
response = await post({ ...removeCups, id: 'milk' });
assert.equal(response.status, 409);
assert.deepEqual((await response.json()).usedBy, ['Flat-white']);
assert.equal((await post({ ...removeCups, id: 'nope' })).status, 404);
assert.equal((await post({ ...removeCups, id: '' })).status, 400);
let view = await (await get(companyId)).json();
assert.ok(!view.products.some((p) => p.id === 'cups'), 'Removed products leave the main list');
assert.ok(
  view.removedProducts.some((p) => p.id === 'cups'),
  'and appear in the removed list',
);
// An edit sent from a stale screen cannot bring a removed product back.
response = await post({
  companyId,
  action: 'product',
  product: product('cups', { name: 'Cups 2' }),
});
assert.equal(response.status, 409);
assert.equal(data(companyId, 'cups').name, 'Cups');
assert.ok(data(companyId, 'cups').removedAt);
// A new order cannot include a removed product.
response = await post({
  companyId,
  action: 'prepare',
  id: crypto.randomUUID(),
  items: [{ id: 'cups', quantity: 1 }],
});
assert.equal(response.status, 400);
assert.match((await response.json()).error, /removed/);
assert.equal(sql.prepare("SELECT count(*) n FROM orders WHERE owner='a'").get().n, 0);
response = await post({ ...removeCups, action: 'restoreProduct' });
assert.deepEqual(await response.json(), { restoredProductId: 'cups' });
response = await post({
  companyId,
  action: 'product',
  product: product('cups', { name: 'Cups 2' }),
});
assert.equal(response.status, 200, 'A restored product can be edited again');
assert.equal(data(companyId, 'cups').name, 'Cups 2');
// Costs (C1): how much one order unit holds is saved with the product, and checked.
response = await post({
  companyId,
  action: 'product',
  product: product('cups', { name: 'Cups 2', contents: { amount: '1000', unitId: 'each' } }),
});
assert.equal(response.status, 200);
assert.deepEqual(data(companyId, 'cups').contents, { amount: '1000', unitId: 'each' });
for (const contents of [
  { amount: '0', unitId: 'each' },
  { amount: '-2', unitId: 'each' },
  { amount: 'lots', unitId: 'each' },
  { amount: '4', unitId: 'bushel' },
  { amount: '4', unitId: 'each', extra: true },
]) {
  response = await post({
    companyId,
    action: 'product',
    product: product('cups', { name: 'Cups 2', contents }),
  });
  assert.equal(response.status, 400, JSON.stringify(contents));
}
assert.deepEqual(data(companyId, 'cups').contents, { amount: '1000', unitId: 'each' });
response = await post({
  companyId,
  action: 'prepare',
  id: crypto.randomUUID(),
  items: [{ id: 'cups', quantity: 2 }],
});
assert.equal(response.status, 200, 'and ordered again');
// Adding a product (2026-12-10): the supplier's code and price can wait; the name, supplier and
// how it comes cannot. A product without a code can't go in an order until it has one.
response = await post({
  companyId,
  action: 'product',
  product: product('syrup', { sku: '', price: 0, priceKnown: false, category: 'Other' }),
});
assert.equal(response.status, 200, await response.clone().text());
assert.equal(data(companyId, 'syrup').sku, '');
response = await post({
  companyId,
  action: 'prepare',
  id: crypto.randomUUID(),
  items: [{ id: 'syrup', quantity: 1 }],
});
assert.equal(response.status, 400);
assert.match((await response.json()).error, /SKU/);
for (const missing of ['name', 'supplier', 'pack', 'unit']) {
  response = await post({
    companyId,
    action: 'product',
    product: product('syrup', { sku: '', [missing]: '  ' }),
  });
  assert.equal(response.status, 400, missing);
}
globalThis.removalRole = 'owner';
response = await post({ companyId, action: 'removeSamples' });
assert.deepEqual(
  await response.json(),
  { removed: 1, kept: [] },
  'The owner removes the last sample',
);
console.log(
  'product removal: hidden not erased, recipes keep products, lists and orders skip removed ones',
);
