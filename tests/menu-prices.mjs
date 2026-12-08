import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Costs step C3: a menu item sells at its linked Clover item's set price, as last seen, or at a
// typed price; its ingredients cost what their products cost per unit (C1).
const out = '.sites-runtime/menu-prices';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * from '../../src/lib/d1-menu-prices';
export * from '../../src/lib/recipe-cost';
export { publishRecipe } from '../../src/lib/d1-recipe-publisher';
export { D1InventoryManagementService } from '../../src/lib/d1-inventory-management';`,
);
await build({
  entryPoints: [`${out}/entry.ts`],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
});
const m = await import(`../${out}/bundle.mjs`);

// Recipe cost: 240 mL of milk at $6 a gallon, 18 g of beans at $12.40 a lb.
const products = [
  { id: 'milk', name: 'milk', price: 2400, pack: '4 × 1 gallon', unit: 'case' },
  { id: 'beans', name: 'beans', price: 6200, pack: '5 lb bag', unit: 'bag' },
  { id: 'lids', name: 'lids', price: 4200, pack: 'assorted', unit: 'case' },
];
const latte = m.recipeCost(
  [
    { productId: 'milk', quantity: { dimension: 'volume', minor: '240000000' } },
    { productId: 'beans', quantity: { dimension: 'mass', minor: '18000000' } },
  ],
  products,
);
const milk = (600 * 240) / 3785.411784,
  beans = (1240 * 18) / 453.59237;
assert.ok(Math.abs(latte.cents - (milk + beans)) < 1e-9, String(latte.cents));
assert.equal(m.centsText(latte.cents), '$0.87');
assert.equal(latte.missing, 0);
const withLid = m.recipeCost(
  [
    { productId: 'milk', quantity: { dimension: 'volume', minor: '240000000' } },
    { productId: 'lids', quantity: { dimension: 'count', minor: '1' } },
  ],
  products,
);
assert.equal(withLid.missing, 1, 'An ingredient without a cost is counted, not guessed');
assert.deepEqual(
  withLid.lines.map((l) => l.cents === null),
  [false, true],
);
assert.equal(m.marginPercent(87, 450), 81);
assert.equal(m.marginPercent(87, 0), null);

// Prices on a database built from every migration.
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
sql.prepare("INSERT INTO companies(id,name,created) VALUES('a','a','now'),('b','b','now')").run();
let clock = Date.now() - 86_400_000;
const stock = new m.D1InventoryManagementService(db);
const recipes = {};
for (const company of ['a', 'b']) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run(company, 'milk', JSON.stringify({ id: 'milk', name: 'milk' }));
  await stock.configure({
    companyId: company,
    actor: 'owner@example.test',
    productId: 'milk',
    operationId: 'setup-' + company,
    stockUnit: { kind: 'curated', id: 'mL' },
    purchaseUnitLabel: 'carton',
    purchaseAmount: '1000',
    openingAmount: '10000',
    effectiveAt: new Date((clock += 1000)).toISOString(),
  });
  for (const name of ['Latte', 'Flat white', 'Special']) {
    const recipeId = crypto.randomUUID();
    recipes[company + name] = recipeId;
    await m.publishRecipe(db, {
      companyId: company,
      operationId: crypto.randomUUID(),
      actor: 'owner@example.test',
      recipeId,
      versionId: crypto.randomUUID(),
      name,
      expectedActiveVersionId: null,
      expectedModifiers: {},
      ingredients: [{ productId: 'milk', amount: '200', unitId: 'mL' }],
      choices: [],
      modifiers: [],
    });
  }
}
// Café a is connected to Clover merchant M1; Latte and Flat white are linked to its items.
sql
  .prepare(
    "INSERT INTO clover_connections(company_id,merchant_id,environment,secret,connected) VALUES('a','M1','sandbox','x','now')",
  )
  .run();
const link = (item, recipe, merchant = 'M1') =>
  sql
    .prepare(
      "INSERT INTO clover_item_mappings(company_id,environment,merchant_id,item_id,recipe_id) VALUES('a','sandbox',?,?,?)",
    )
    .run(merchant, item, recipe);
const seen = (item, cents, type = 'FIXED', merchant = 'M1') =>
  sql
    .prepare(
      "INSERT INTO clover_item_prices(company_id,environment,merchant_id,item_id,price_cents,price_type,seen_at) VALUES('a','sandbox',?,?,?,?,'2026-12-07T10:00:00Z')",
    )
    .run(merchant, item, cents, type);
link('I-latte', recipes.aLatte);
seen('I-latte', 450);
link('I-flat', recipes['aFlat white']);
seen('I-flat', 500, 'VARIABLE'); // asked at the till: not a set price
link('I-old', recipes.aSpecial, 'M0'); // an old merchant, no longer connected
seen('I-old', 999, 'FIXED', 'M0');
seen('I-unlinked', 300); // on the menu but not linked to a recipe

// Typed prices: a manager's for Flat white; Latte's typed price loses to Clover's.
assert.deepEqual(
  await m.setTypedPrice(db, {
    companyId: 'a',
    recipeId: recipes['aFlat white'],
    cents: 475,
    actor: 'm@x',
  }),
  { cents: 475 },
);
await m.setTypedPrice(db, { companyId: 'a', recipeId: recipes.aLatte, cents: 100, actor: 'm@x' });
let prices = await m.readMenuPrices(db, 'a');
const priceOf = (recipeId) => prices.find((p) => p.recipeId === recipeId);
assert.deepEqual(
  { ...priceOf(recipes.aLatte), at: undefined },
  { recipeId: recipes.aLatte, cents: 450, source: 'clover', at: undefined },
  'Clover wins',
);
assert.equal(priceOf(recipes['aFlat white']).source, 'typed', 'Variable Clover price ignored');
assert.equal(priceOf(recipes['aFlat white']).cents, 475);
assert.equal(priceOf(recipes.aSpecial), undefined, 'Old merchant ignored');
assert.equal(prices.length, 2);
// Clearing a typed price; refusing bad input and other cafés' recipes.
assert.deepEqual(
  await m.setTypedPrice(db, {
    companyId: 'a',
    recipeId: recipes['aFlat white'],
    cents: null,
    actor: 'm@x',
  }),
  { cleared: true },
);
prices = await m.readMenuPrices(db, 'a');
assert.equal(priceOf(recipes['aFlat white']), undefined);
for (const cents of [0, -5, 1.5, 100000001])
  await assert.rejects(
    m.setTypedPrice(db, { companyId: 'a', recipeId: recipes.aSpecial, cents, actor: 'm@x' }),
    m.MenuPriceError,
    String(cents),
  );
await assert.rejects(
  m.setTypedPrice(db, { companyId: 'a', recipeId: recipes.bLatte, cents: 400, actor: 'm@x' }),
  /wasn’t found/,
  "Another café's recipe",
);
assert.deepEqual(await m.readMenuPrices(db, 'b'), [], 'Café b sees none of café a’s prices');
assert.throws(
  () => sql.prepare("INSERT INTO menu_item_prices VALUES('a','x',0,'now','m')").run(),
  /constraint/i,
  'The database refuses a zero price',
);
console.log('PASS: menu item cost and selling price, from Clover or typed, per café.');
