import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Costs step C2: what stock is worth and what the last 7 days' waste cost, priced with each
// product's cost per unit (C1). Products without a cost are listed, never guessed.
const out = '.sites-runtime/stock-money';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * from '../../src/lib/stock-money';
export { readWasteTotals } from '../../src/lib/d1-waste-totals';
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
const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${what}: ${actual}`);
const product = (id, price, pack, extra = {}) => ({
  id,
  name: id,
  price,
  pack,
  unit: 'case',
  ...extra,
});
const products = [
  product('milk', 2400, '4 × 1 gallon'),
  product('beans', 6200, '5 lb bag'),
  product('cups', 7400, '1,000 cups'),
  product('mystery', 1000, 'assorted'),
  product('free', 0, '4 × 1 gallon'),
];

// Stock value: 2 gallons of milk ($12), 2.5 lb of beans ($31), 150 cups ($11.10).
const gallon = 3785.411784,
  pound = 453.59237;
const value = m.stockValue(products, [
  {
    productId: 'milk',
    dimension: 'volume',
    onHand: { minor: String(Math.round(2 * gallon * 1e6)) },
  },
  {
    productId: 'beans',
    dimension: 'mass',
    onHand: { minor: String(Math.round(2.5 * pound * 1e6)) },
  },
  { productId: 'cups', dimension: 'count', onHand: { minor: '150' } },
  { productId: 'mystery', dimension: 'count', onHand: { minor: '3' } },
  { productId: 'free', dimension: 'volume', onHand: { minor: '1000000' } },
  { productId: 'gone', dimension: 'count', onHand: { minor: '0' } },
]);
near(value.cents, 1200 + 3100 + 1110, 'stock value');
assert.deepEqual(value.unpriced, ['mystery', 'free'], 'Listed, not guessed; empty stock skipped');
assert.equal(m.dollars(value.cents), '$54.10');
assert.equal(m.dollars(124050), '$1,240.50');
assert.equal(m.amountValue(products[0], { dimension: 'count', minor: '2' }), 1200, 'Cartons');
assert.equal(m.amountValue(undefined, { dimension: 'count', minor: '2' }), null);

// Waste totals from the stock history: last 7 days, waste only, put-back waste nets out.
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
const now = new Date();
let clock = now.getTime() - 20 * 86_400_000;
const at = (daysAgo) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
const stock = new m.D1InventoryManagementService(db);
for (const company of ['a', 'b']) {
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run(company, 'milk', JSON.stringify({ id: 'milk', name: 'milk' }));
  await stock.configure({
    companyId: company,
    actor: 'owner@example.test',
    productId: 'milk',
    operationId: 'setup-' + company,
    stockUnit: { kind: 'curated', id: 'each' },
    purchaseUnitLabel: 'case',
    purchaseAmount: '4',
    openingAmount: '40',
    effectiveAt: new Date((clock += 1000)).toISOString(),
  });
}
const version = (company) =>
  sql
    .prepare(
      "SELECT version FROM inventory_balances_exact WHERE company_id=? AND product_id='milk'",
    )
    .get(company).version;
const move = (company, action, amount, effectiveAt) =>
  stock.recordMovement({
    companyId: company,
    productId: 'milk',
    operationId: crypto.randomUUID(),
    expectedVersion: version(company),
    actor: 'manager@example.test',
    action,
    amount,
    unitId: 'each',
    effectiveAt,
    note: '',
    ...(action === 'waste' ? { wasteReason: 'spoiled' } : {}),
  });
await move('a', 'waste', '5', at(10)); // too old
await move('a', 'waste', '2', at(3));
await move('a', 'use', '4', at(2)); // not waste
await move('a', 'waste', '1', at(1));
await move('b', 'waste', '9', at(1)); // another café
const totals = await m.readWasteTotals(db, 'a', now);
assert.equal(totals.since, at(7));
assert.deepEqual(totals.products, [{ productId: 'milk', dimension: 'count', minor: '3' }]);
const cost = m.wasteCost([product('milk', 2400, '4 × 1 gallon')], totals.products);
near(cost.cents, 1800, '3 cartons at $6');
assert.deepEqual((await m.readWasteTotals(db, 'none', now)).products, []);
console.log(
  'PASS: stock value and the last 7 days’ waste cost, priced per product; unpriced listed.',
);
