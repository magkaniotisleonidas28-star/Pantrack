// Mark all other Clover items Not tracked in one step (decision 0012, owner request 2026-12-12).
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
  ['route', 'src/app/api/clover/not-tracked/route.ts'],
])
  await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: `.sites-runtime/clover-markall-${name}.mjs`,
    plugins: [plugin],
    alias: { '@': './src' },
    logLevel: 'silent',
  });
const { syncClover } = await import('../.sites-runtime/clover-markall-sync.mjs');
const { encrypt } = await import('../.sites-runtime/clover-markall-crypto.mjs');
const notTracked = await import('../.sites-runtime/clover-markall-route.mjs');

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
const read = async (companyId = 'a') => {
  const response = await notTracked.GET(
    new Request('https://test/api/clover/not-tracked?companyId=' + companyId),
  );
  return { status: response.status, body: await response.json() };
};
const post = async (body, url = 'https://test/api/clover/not-tracked', api = notTracked) => {
  const response = await api.POST(
    new Request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://test' },
      body: JSON.stringify({ companyId: 'a', ...body }),
    }),
  );
  return { status: response.status, body: await response.json() };
};
const mark = (kind, externalId, extra = {}) => post({ action: 'mark', kind, externalId, ...extra });
const changes = () =>
  sql
    .prepare(
      "SELECT kind,external_id,action,actor FROM clover_not_tracked_changes WHERE company_id='a' ORDER BY at,rowid",
    )
    .all()
    .map((row) => `${row.action} ${row.kind} ${row.external_id} by ${row.actor}`);

const markAll = () => post({ action: 'markUnlinkedItems' });
const countAll = () => post({ action: 'countUnlinkedItems' });
const itemMarks = () =>
  sql
    .prepare(
      "SELECT kind,external_id,name,marked_by FROM clover_not_tracked WHERE company_id='a' ORDER BY external_id",
    )
    .all();

// --- Mocked Clover menu: 205 items over three pages ------------------------------
// LATTE is linked, GIFT is already Not tracked, one is hidden and one deleted, so
// 201 items are left to mark.
const menu = [
  { id: 'LATTE', name: 'Latte' },
  { id: 'GIFT', name: 'Gift card' },
  { id: 'HIDDEN', name: 'Old special', hidden: true },
  { id: 'GONE', name: 'Gone', deleted: true },
  ...Array.from({ length: 201 }, (_, i) => ({
    id: 'ITEM' + String(i).padStart(3, '0'),
    name: 'Item ' + i,
  })),
];
let menuDownAtOffset = null;
const harnessFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url));
  if (u.pathname.endsWith('/items')) {
    const offset = Number(u.searchParams.get('offset')),
      limit = Number(u.searchParams.get('limit'));
    if (offset === menuDownAtOffset) return new Response('down', { status: 500 });
    return Response.json({ elements: menu.slice(offset, offset + limit) });
  }
  return harnessFetch(url, init);
};

// --- Paused sales: a pastry alone, and a latte with a pastry ---------------------
sell('pastry', line('p1', 'ITEM000'));
sell('combo', line('c1', 'LATTE'), line('c2', 'ITEM001'));
await syncClover('a');
assert.equal(state('pastry'), 'held:unknown_item');
assert.equal(state('combo'), 'held:unknown_item');
assert.equal(cups(), '10');
as('owner');
assert.equal((await mark('item', 'GIFT', { name: 'Gift card' })).status, 200);
const before = changes().length;

// --- Who can mark them all ----------------------------------------------------------
for (const [user, status] of [
  [null, 401],
  ['employee', 403],
  ['owner-b', 403],
]) {
  as(user);
  assert.equal((await countAll()).status, status, `${user}: count refused`);
  assert.equal((await markAll()).status, status, `${user}: mark all refused`);
}
assert.equal(changes().length, before, 'refused requests change nothing');
assert.equal(itemMarks().length, 1);

// --- Counting changes nothing -------------------------------------------------------
as('manager');
const counted = await countAll();
assert.equal(counted.status, 200);
assert.deepEqual(counted.body, { toMark: 201, linked: 1, alreadyMarked: 1 });
assert.equal(itemMarks().length, 1, 'counting marks nothing');

// --- Clover down part-way: nothing is marked -----------------------------------------
menuDownAtOffset = 100;
const down = await markAll();
assert.equal(down.status, 400, 'a failed menu read refuses');
assert.ok(down.body.error, 'and says why');
assert.equal(itemMarks().length, 1, 'nothing marked when the menu read fails');
assert.equal(changes().length, before);
menuDownAtOffset = null;

// --- Mark them all, in a fixed number of database statements -------------------------
let prepared = 0;
const prepare = globalThis.testDB.prepare;
globalThis.testDB.prepare = (query) => {
  prepared++;
  return prepare(query);
};
const marked = await markAll();
globalThis.testDB.prepare = prepare;
assert.equal(marked.status, 200);
assert.deepEqual(marked.body, { ok: true, marked: 201 });
assert.ok(prepared <= 20, `marking 201 items used ${prepared} statements, not one per item`);
const rows = itemMarks();
assert.equal(rows.length, 202);
assert.ok(
  rows.every((row) => row.kind === 'item'),
  'options are never marked in bulk',
);
assert.ok(!rows.some((row) => ['LATTE', 'HIDDEN', 'GONE'].includes(row.external_id)));
assert.deepEqual(
  { ...rows.find((row) => row.external_id === 'ITEM000') },
  { kind: 'item', external_id: 'ITEM000', name: 'Item 0', marked_by: 'manager@example.test' },
);
assert.equal(
  rows.find((row) => row.external_id === 'GIFT').marked_by,
  'owner@example.test',
  'an earlier mark is kept as it was',
);
const logged = changes().slice(before);
assert.equal(logged.length, 201, 'each new mark is logged once');
assert.ok(logged.every((entry) => /^mark item ITEM\d{3} by manager@example\.test$/.test(entry)));
assert.equal(
  new Set(
    sql
      .prepare("SELECT change_id FROM clover_not_tracked_changes WHERE company_id='a'")
      .all()
      .map((row) => row.change_id),
  ).size,
  before + 201,
  'every log entry has its own id',
);

// --- Again: nothing left to mark --------------------------------------------------------
assert.deepEqual((await markAll()).body, { ok: true, marked: 0 });
assert.equal(changes().length, before + 201, 'repeating logs nothing');
assert.deepEqual((await countAll()).body, { toMark: 0, linked: 1, alreadyMarked: 202 });

// --- Paused sales are ready to try again ------------------------------------------------
const view = (await read()).body;
assert.deepEqual(view.unlinked.entries, [], 'nothing waits on a link any more');
assert.equal(view.unlinked.readySales, 2, 'both paused sales are ready to try again');
assert.equal(cups(), '10', 'nothing is taken off stock until a sale is tried again');

// --- Owners can do it too, and an unconnected café is told to connect -------------------
as('owner');
assert.deepEqual((await markAll()).body, { ok: true, marked: 0 });
as('owner-b');
assert.equal(
  (await post({ companyId: 'b', action: 'markUnlinkedItems' })).body.error,
  'Connect Clover first.',
);

console.log('Mark all others Not tracked: items only, logged once each, owners and managers only.');
