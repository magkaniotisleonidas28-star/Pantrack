// Clearer Sales history: item names, what came off stock, today's counts and paging.
// Fictional sandbox data only; Clover is mocked and never contacted.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime', { recursive: true });
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const entry of JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries)
  sql.exec(readFileSync(`drizzle/${entry.tag}.sql`, 'utf8'));

class Statement {
  constructor(query, values = []) {
    this.query = query;
    this.values = values;
  }
  bind(...values) {
    return new Statement(this.query, values);
  }
  async first() {
    return sql.prepare(this.query).get(...this.values) ?? null;
  }
  async all() {
    return { results: sql.prepare(this.query).all(...this.values) };
  }
  async run() {
    if (/^\s*SELECT\b/i.test(this.query))
      return { results: sql.prepare(this.query).all(...this.values), meta: { changes: 0 } };
    const r = sql.prepare(this.query).run(...this.values);
    return { results: [], meta: { changes: Number(r.changes) } };
  }
}
globalThis.testDB = {
  prepare(query) {
    return new Statement(query);
  },
  async batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = [];
      for (const item of statements) results.push(await item.run());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};
globalThis.testEnv = {
  CLOVER_ENVIRONMENT: 'sandbox',
  CLOVER_CLIENT_ID: 'app',
  CLOVER_CLIENT_SECRET: 'secret',
  VENDOR_ENCRYPTION_KEY: btoa('a'.repeat(32)),
  PANTRACK_CLOVER_SYNC_ENABLED: 'enabled',
  PANTRACK_EXACT_INVENTORY_PREVIEW: 'enabled',
  APP_ORIGIN: 'https://test',
};
globalThis.testUser = null;
const plugin = {
  name: 'mocks',
  setup(b) {
    b.onResolve({ filter: /^cloudflare:workers$|^@\/db\/raw$|chatgpt-auth/ }, (args) => ({
      path: args.path,
      namespace: 'mock',
    }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({
      contents:
        args.path === 'cloudflare:workers'
          ? 'export const env=globalThis.testEnv'
          : args.path.includes('chatgpt-auth')
            ? 'export async function getChatGPTUser(){return globalThis.testUser}'
            : 'export function database(){return globalThis.testDB}',
    }));
  },
};
for (const [name, path] of [
  ['sync', 'src/lib/clover-sync.ts'],
  ['crypto', 'src/lib/vendor-adapter.ts'],
  ['runtime', 'src/lib/d1-sales-runtime.ts'],
  ['history', 'src/lib/d1-sales-history.ts'],
  ['events', 'src/app/api/sales/events/route.ts'],
])
  await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: `.sites-runtime/sales-history-${name}.mjs`,
    plugins: [plugin],
    alias: { '@': './src' },
    logLevel: 'silent',
  });
const { syncClover } = await import('../.sites-runtime/sales-history-sync.mjs');
const { encrypt } = await import('../.sites-runtime/sales-history-crypto.mjs');
const { ingestLocalSale, localUserActor } =
  await import('../.sites-runtime/sales-history-runtime.mjs');
const { salesHistoryPage, saleDetails } =
  await import('../.sites-runtime/sales-history-history.mjs');
const eventsApi = await import('../.sites-runtime/sales-history-events.mjs');

const now = Date.now(),
  cutoff = new Date(now - 600_000).toISOString(),
  started = now - 300_000;

// --- Fixture café: a latte takes one cup -------------------------------------
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies VALUES (?,?,?)').run(id, id, cutoff);
for (const [user, company, role] of [
  ['owner', 'a', 'owner'],
  ['manager', 'a', 'manager'],
  ['employee', 'a', 'employee'],
  ['owner-b', 'b', 'owner'],
])
  sql.prepare('INSERT INTO memberships VALUES (?,?,?)').run(user, company, role);
sql.prepare('INSERT INTO products VALUES (?,?,?)').run('a', 'cup', '{}');
sql
  .prepare('INSERT INTO product_unit_versions VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL)')
  .run('a', 'cup', 'canonical', 1, 'curated', 'count', 'canonical', '1', '1', 'fixture', cutoff);
sql
  .prepare(
    'INSERT INTO inventory_config_versions(company_id,product_id,id,version,status,stock_unit_id,stock_unit_version,purchase_unit_label,purchase_quantity_minor,legacy_units_per_pack,effective_from,replaced_at,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,NULL,?,NULL,?,?)',
  )
  .run('a', 'cup', 'active', 1, 'active', 'canonical', 1, 'unit', '1', cutoff, 'fixture', cutoff);
sql
  .prepare("INSERT INTO inventory_balances_exact VALUES (?,?,?,?,?,'0','0',?,?,?)")
  .run('a', 'cup', 'active', 'count', '10', 1, cutoff, cutoff);
sql.prepare('INSERT INTO recipe_lineages VALUES (?,?,?,?)').run('a', 'drink', 'fixture', cutoff);
sql
  .prepare("INSERT INTO recipe_versions VALUES (?,?,?,1,'draft',?,NULL,NULL,0,?,?)")
  .run('a', 'drink', 'drink-v1', 'Latte', 'fixture', cutoff);
sql
  .prepare(
    "INSERT INTO recipe_version_ingredients VALUES (?,?,?,?,?,'canonical',1,?,?,?,'canonical',NULL)",
  )
  .run('a', 'drink', 'drink-v1', 0, 'cup', 'count', '1', '1');
sql
  .prepare(
    "UPDATE recipe_versions SET status='active',active_from=? WHERE company_id='a' AND recipe_id='drink'",
  )
  .run(cutoff);
sql
  .prepare('INSERT INTO clover_item_mappings VALUES (?,?,?,?,?)')
  .run('a', 'sandbox', 'merchant', 'LATTE', 'drink');
const token = {
  access_token: 'access',
  refresh_token: 'refresh',
  access_token_expiration: Math.floor(now / 1000) + 3600,
  refresh_token_expiration: Math.floor(now / 1000) + 86400,
};
sql
  .prepare('INSERT INTO clover_connections VALUES (?,?,?,?,?,?,0)')
  .run('a', 'merchant', 'sandbox', await encrypt(JSON.stringify(token), 'clover:a'), cutoff, null);
sql
  .prepare(
    'INSERT INTO clover_sync_state(company_id,environment,merchant_id,started_at,checkpoint,lease_until) VALUES (?,?,?,?,?,0)',
  )
  .run('a', 'sandbox', 'merchant', started, started);

// --- Mocked Clover ------------------------------------------------------------
let tick = 0;
const orders = [];
const line = (id, item, ...mods) => ({
  id,
  item: { id: item },
  modifications: { elements: mods.map((m, i) => ({ id: `${id}-m${i}`, modifier: { id: m } })) },
});
function sell(id, ...lines) {
  const modifiedTime = now - 200_000 + ++tick * 1000;
  orders.push({
    id,
    createdTime: started + 1000,
    modifiedTime,
    total: 500,
    paymentState: 'PAID',
    payments: { elements: [{ id: 'pay-' + id, createdTime: modifiedTime - 500 }] },
    lineItems: { elements: lines },
  });
}
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (!u.hostname.endsWith('clover.com')) throw new Error('Only the mocked Clover may be called.');
  if (u.pathname.endsWith('/orders')) {
    if (u.searchParams.getAll('filter').some((value) => value.startsWith('deletedTime')))
      return Response.json({ elements: [] });
    return Response.json({
      elements: orders
        .map((o) => ({ id: o.id, modifiedTime: o.modifiedTime }))
        .sort((x, y) => x.modifiedTime - y.modifiedTime || (x.id < y.id ? -1 : 1)),
    });
  }
  return Response.json(
    orders.find((o) => o.id === decodeURIComponent(u.pathname.split('/').pop())),
  );
};
const cups = () =>
  sql
    .prepare(
      "SELECT on_hand_minor FROM inventory_balances_exact WHERE company_id='a' AND product_id='cup'",
    )
    .get().on_hand_minor;
const state = (id) => {
  const row = sql
    .prepare(
      "SELECT s.state,s.last_reason FROM sales_events e JOIN sales_event_states s ON s.company_id=e.company_id AND s.event_key=e.event_key WHERE e.company_id='a' AND e.external_order_id=? ORDER BY e.revision DESC",
    )
    .get(id);
  return row && `${row.state}:${row.last_reason}`;
};
// --- Route helpers --------------------------------------------------------------
const as = (user) => {
  globalThis.testUser = user ? { userId: user, email: `${user}@example.test` } : null;
};
const get = async (query) => {
  const response = await eventsApi.GET(new Request('https://test/api/sales/events?' + query));
  return { status: response.status, body: await response.json() };
};
const find = (sales, id) => sales.find((sale) => sale.externalReference.endsWith(id));
const plain = (value) => JSON.parse(JSON.stringify(value));

// --- Sales: a latte alone, a mixed order, an unknown item, a sale by hand ---------
sql.prepare("UPDATE products SET data=? WHERE owner='a' AND id='cup'").run('{"name":"12 oz cups"}');
sql
  .prepare('INSERT INTO clover_not_tracked VALUES (?,?,?,?,?,?,?,?)')
  .run('a', 'sandbox', 'merchant', 'item', 'GIFT', 'Gift card', 'owner@example.test', cutoff);
sell('latte-only', line('a1', 'LATTE'));
sell('mixed', line('m1', 'LATTE', 'TOGO'), line('m2', 'GIFT'));
sell('mystery', line('y1', 'MYSTERY'));
sell('latte-gift', line('g1', 'LATTE'), line('g2', 'GIFT'));
sell('custom', { id: 'c1', modifications: { elements: [] } });
sell('gift-only', line('o1', 'GIFT'));
await syncClover('a');
assert.equal(state('latte-only'), 'applied:inventory_applied');
assert.equal(state('mixed'), 'held:unknown_modifier');
assert.equal(state('mystery'), 'held:unknown_item');
assert.equal(state('latte-gift'), 'applied:inventory_applied');
assert.equal(state('custom'), 'held:clover_custom_amount');
assert.equal(state('gift-only'), 'applied:not_tracked_noop');
// Clover sends the mixed order again, changed: the older copy is replaced.
orders.find((o) => o.id === 'mixed').modifiedTime += 30_000;
await syncClover('a');
assert.equal(
  sql
    .prepare(
      "SELECT count(*) AS n FROM sales_event_states WHERE company_id='a' AND state='superseded'",
    )
    .get().n,
  1,
  'the older copy of the mixed order is replaced',
);
const byHand = await ingestLocalSale({
  db: globalThis.testDB,
  companyId: 'a',
  source: 'manual',
  reference: 'Morning tally',
  occurredAt: new Date(now - 100_000).toISOString(),
  lines: [{ recipeId: 'drink', quantity: 2 }],
  actor: localUserActor({ userId: 'owner' }, 'a', 'owner'),
});
assert.ok(byHand, 'the sale by hand was recorded');
assert.equal(cups(), '6', 'four cups came off stock');

// --- One page: names, statuses and amounts --------------------------------------------
const page = plain(await salesHistoryPage(globalThis.testDB, 'a', { limit: 50, since: cutoff }));
assert.equal(page.sales.length, 7, 'each order once; the replaced copy is not listed');
assert.ok(page.sales.every((sale) => sale.state !== 'superseded'));
assert.equal(page.nextBefore, null);
assert.deepEqual(page.today, { sales: 7, taken: 3, notTracked: 1, paused: 3 });
assert.deepEqual(find(page.sales, 'latte-only').detail, {
  items: [{ name: 'Latte', quantity: '1', status: 'taken', options: [] }],
  used: [{ productId: 'cup', name: '12 oz cups', dimension: 'count', minor: '1' }],
  unreadable: false,
});
assert.deepEqual(find(page.sales, 'mixed').detail, {
  items: [
    {
      name: 'Latte',
      quantity: '1',
      status: 'linked',
      options: [{ name: 'Option TOGO', status: 'waiting' }],
    },
    { name: 'Gift card', quantity: '1', status: 'not_tracked', options: [] },
  ],
  used: [],
  unreadable: false,
});
assert.deepEqual(find(page.sales, 'mystery').detail.items, [
  { name: 'Clover item MYSTERY', quantity: '1', status: 'waiting', options: [] },
]);
assert.deepEqual(
  find(page.sales, 'latte-gift').detail.items,
  [
    { name: 'Latte', quantity: '1', status: 'taken', options: [] },
    { name: 'Gift card', quantity: '1', status: 'not_tracked', options: [] },
  ],
  'a sale that came off stock still shows its Not tracked item',
);
assert.deepEqual(find(page.sales, 'custom').detail, { items: [], used: [], unreadable: true });
assert.deepEqual(find(page.sales, 'Morning tally').detail, {
  items: [{ name: 'Latte', quantity: '2', status: 'taken', options: [] }],
  used: [{ productId: 'cup', name: '12 oz cups', dimension: 'count', minor: '2' }],
  unreadable: false,
});

// --- Today counts only today; paging never repeats or skips ----------------------------
const later = plain(
  await salesHistoryPage(globalThis.testDB, 'a', {
    limit: 50,
    since: new Date(now + 60_000).toISOString(),
  }),
);
assert.deepEqual(later.today, { sales: 0, taken: 0, notTracked: 0, paused: 0 });
assert.equal(plain(await salesHistoryPage(globalThis.testDB, 'a', { limit: 50 })).today, null);
const first = plain(await salesHistoryPage(globalThis.testDB, 'a', { limit: 4 }));
assert.equal(first.sales.length, 4);
assert.ok(first.nextBefore, 'more to load');
const second = plain(
  await salesHistoryPage(globalThis.testDB, 'a', { limit: 4, before: first.nextBefore }),
);
assert.equal(second.sales.length, 3);
assert.equal(second.nextBefore, null);
assert.equal(
  new Set([...first.sales, ...second.sales].map((sale) => sale.eventKey)).size,
  7,
  'every sale once across pages',
);
assert.deepEqual(
  plain(await salesHistoryPage(globalThis.testDB, 'b', { limit: 50 })).sales,
  [],
  'another café sees nothing',
);

// --- The route: owners and managers get the details --------------------------------------
as(null);
assert.equal((await get('companyId=a&view=history')).status, 401, 'signed out');
as('employee');
assert.equal((await get('companyId=a&view=history')).status, 403, 'Staff keep the short view');
const staff = await get('companyId=a');
assert.equal(staff.status, 200);
assert.equal(staff.body.details, undefined, 'Staff get no details');
assert.deepEqual(Object.keys(staff.body.events[0]).sort(), ['occurredAt', 'state']);
as('owner-b');
assert.equal((await get('companyId=a&view=history')).status, 403, 'another café is refused');
as('manager');
const history = await get('companyId=a&view=history&since=' + encodeURIComponent(cutoff));
assert.equal(history.status, 200);
assert.equal(history.body.sales.length, 7);
assert.deepEqual(history.body.today, { sales: 7, taken: 3, notTracked: 1, paused: 3 });
assert.equal(history.body.measurementSystem, 'us');
assert.equal(find(history.body.sales, 'latte-only').detail.items[0].status, 'taken');
const paged = await get('companyId=a&view=history&limit=3');
assert.equal(paged.body.sales.length, 3, 'the page size is honoured');
const rest = await get(
  'companyId=a&view=history&limit=3&before=' + encodeURIComponent(paged.body.nextBefore),
);
assert.equal(rest.body.sales.length, 3);
assert.equal((await get('companyId=a&view=history&limit=500')).status, 400, 'page size is bounded');
const recent = await get('companyId=a');
assert.equal(recent.status, 200);
for (const event of recent.body.events)
  assert.ok(recent.body.details[event.eventKey], 'every listed sale has its details');

// Linking an item later doesn't change a sale that already came off stock.
sql
  .prepare('INSERT INTO clover_item_mappings VALUES (?,?,?,?,?)')
  .run('a', 'sandbox', 'merchant', 'GIFT', 'drink');
const relinked = plain(
  await saleDetails(globalThis.testDB, 'a', [find(page.sales, 'latte-gift').eventKey]),
);
assert.deepEqual(Object.values(relinked)[0].items[1], {
  name: 'Gift card',
  quantity: '1',
  status: 'not_tracked',
  options: [],
});
sql.prepare("DELETE FROM clover_item_mappings WHERE company_id='a' AND item_id='GIFT'").run();

// A sale that came off stock and then changed in Clover still counts once, as taken.
const changed = orders.find((o) => o.id === 'latte-only');
changed.lineItems.elements.push(line('a2', 'MYSTERY'));
changed.modifiedTime += 60_000;
await syncClover('a');
const after = plain(await salesHistoryPage(globalThis.testDB, 'a', { limit: 50, since: cutoff }));
assert.deepEqual(
  after.sales.filter((x) => x.externalReference.endsWith('latte-only')).map((x) => x.state),
  ['held', 'applied'],
  'the change is paused; the sale already taken stays',
);
assert.deepEqual(after.today, { sales: 7, taken: 3, notTracked: 1, paused: 3 });

// A product without a name is never blank.
sql.prepare("UPDATE products SET data='{}' WHERE owner='a' AND id='cup'").run();
const unnamed = plain(await salesHistoryPage(globalThis.testDB, 'a', { limit: 50 }));
assert.equal(
  unnamed.sales.find((x) => x.externalReference.endsWith('latte-only') && x.state === 'applied')
    .detail.used[0].name,
  'A product',
);

console.log(
  'Sales history: names, what came off stock, today and paging; details for owners and managers.',
);
