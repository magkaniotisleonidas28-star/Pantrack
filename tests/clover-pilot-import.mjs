// Decision 0018: sales import with the pilot café's own Clover token, on
// Clover's live system. Nothing is read until the owner chooses "Start
// importing sales from now"; only that café and token import; sales before the
// starting point stay out. Local mocked-provider evidence only; no Clover
// account is contacted.
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

mkdirSync('.sites-runtime', { recursive: true });
const sql = new DatabaseSync(':memory:');
for (const f of readdirSync('drizzle')
  .filter((f) => f.endsWith('.sql'))
  .sort())
  sql.exec(readFileSync('drizzle/' + f, 'utf8'));
globalThis.testDB = {
  prepare(query) {
    let v = [];
    return {
      bind(...values) {
        v = values;
        return this;
      },
      async run() {
        if (/^\s*SELECT\b/i.test(query) || /\bRETURNING\b/i.test(query))
          return { results: sql.prepare(query).all(...v), meta: { changes: 0 } };
        const result = sql.prepare(query).run(...v);
        return { results: [], meta: { changes: Number(result.changes) } };
      },
      async first() {
        return sql.prepare(query).get(...v) || null;
      },
      async all() {
        return { results: sql.prepare(query).all(...v) };
      },
    };
  },
  async batch(s) {
    sql.exec('BEGIN');
    try {
      const results = [];
      for (const i of s) results.push(await i.run());
      sql.exec('COMMIT');
      return results;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  },
};

const TOKEN = 'pilot-token-0f3c9a7e-1b2d-4c5e-8f90-a1b2c3d4e5f6',
  MERCHANT = 'MERCHANTPILOT1',
  API = 'https://api.clover.com';
const pilotEnv = (change = {}) => ({
  APP_ORIGIN: 'https://test',
  CLOVER_ENVIRONMENT: 'production',
  VENDOR_ENCRYPTION_KEY: btoa('a'.repeat(32)),
  PANTRACK_CLOVER_SYNC_ENABLED: 'enabled',
  CLOVER_PILOT_MERCHANT_TOKEN: TOKEN,
  CLOVER_PILOT_COMPANY_ID: 'pilot',
  CLOVER_PILOT_MERCHANT_ID: MERCHANT,
  ...change,
});
globalThis.testEnv = pilotEnv();
const owner = { userId: 'owner', email: 'owner@example.test' };
globalThis.testUser = owner;
for (const [id, name] of [
  ['pilot', 'Pilot Cafe'],
  ['other', 'Other Cafe'],
])
  sql.prepare('INSERT INTO companies VALUES (?,?,?)').run(id, name, 'now');
for (const [user, company, role] of [
  ['owner', 'pilot', 'owner'],
  ['owner', 'other', 'owner'],
  ['manager', 'pilot', 'manager'],
  ['employee', 'pilot', 'employee'],
])
  sql.prepare('INSERT INTO memberships VALUES (?,?,?)').run(user, company, role);

const plugin = {
  name: 'mocks',
  setup(b) {
    b.onResolve({ filter: /chatgpt-auth|db\/raw|^cloudflare:workers$/ }, (a) => ({
      path: a.path,
      namespace: 'mock',
    }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({
      contents: a.path.includes('chatgpt-auth')
        ? 'export async function getChatGPTUser(){return globalThis.testUser}'
        : a.path.includes('cloudflare:')
          ? 'export const env=new Proxy({},{get:(_,k)=>globalThis.testEnv[k]})'
          : 'export function database(){return globalThis.testDB}',
    }));
  },
};
for (const [name, path] of [
  ['route', 'src/app/api/clover/route.ts'],
  ['scheduled', 'src/lib/clover-scheduled.ts'],
  ['sync', 'src/lib/clover-sync.ts'],
  ['crypto', 'src/lib/vendor-adapter.ts'],
])
  await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: '.sites-runtime/clover-pilot-import-' + name + '.mjs',
    plugins: [plugin],
  });
const api = await import('../.sites-runtime/clover-pilot-import-route.mjs'),
  scheduled = await import('../.sites-runtime/clover-pilot-import-scheduled.mjs'),
  { cloverSyncEnabled } = await import('../.sites-runtime/clover-pilot-import-sync.mjs'),
  { encrypt } = await import('../.sites-runtime/clover-pilot-import-crypto.mjs');
console.error = () => {};

// --- Where import may run ---------------------------------------------------
for (const [change, expected, why] of [
  [{}, true, 'live system with the pilot token set up'],
  [{ PANTRACK_CLOVER_SYNC_ENABLED: 'disabled' }, false, 'switched off'],
  [{ PANTRACK_CLOVER_SYNC_ENABLED: undefined }, false, 'not set'],
  [{ CLOVER_PILOT_MERCHANT_TOKEN: undefined }, false, 'live system without a pilot token'],
  [{ CLOVER_PILOT_COMPANY_ID: '' }, false, 'pilot token with no café'],
  [{ CLOVER_ENVIRONMENT: 'sandbox' }, true, 'sandbox, unchanged'],
  [{ CLOVER_ENVIRONMENT: undefined }, false, 'no environment'],
]) {
  globalThis.testEnv = pilotEnv(change);
  assert.equal(cloverSyncEnabled(), expected, why);
}
globalThis.testEnv = pilotEnv();

// --- Pretend live Clover ------------------------------------------------------
// Orders by ID. The list honours modifiedTime/deletedTime filters like Clover;
// each order's own details say whether it is paid.
const orders = new Map();
const paidOrder = (id, at, extra = {}) => ({
  id,
  createdTime: at,
  modifiedTime: at,
  paymentState: 'PAID',
  state: 'locked',
  total: 450,
  lineItems: { elements: [{ id: 'L-' + id, item: { id: 'LATTE' }, name: 'Latte', price: 450 }] },
  payments: { elements: [{ id: 'P-' + id, result: 'SUCCESS', amount: 450, createdTime: at }] },
  ...extra,
});
let calls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  calls.push({ url, method: (init.method || 'GET').toUpperCase() });
  assert.equal(init.redirect, 'manual');
  assert.equal(url.origin, API, 'only Clover’s live API');
  assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + TOKEN);
  const merchant = url.pathname.match(/^\/v3\/merchants\/([^/]+)(\/.*)?$/);
  if (!merchant || merchant[1] !== MERCHANT) return new Response(null, { status: 404 });
  const rest = merchant[2] ?? '';
  if (!rest) return Response.json({ id: MERCHANT, name: 'Pilot Cafe' });
  if (url.searchParams.get('limit') === '1') return Response.json({ elements: [] });
  if (rest === '/orders') {
    const filters = url.searchParams.getAll('filter');
    const field = filters[0].split(/[<>=]/)[0];
    if (field === 'deletedTime') return Response.json({ elements: [] });
    const test = (order) =>
      filters.every((f) => {
        const [, key, op, value] = f.match(/^(\w+)(>=|<=|>|=)(\d+)$/);
        const v = order[key];
        return op === '>='
          ? v >= +value
          : op === '<='
            ? v <= +value
            : op === '>'
              ? v > +value
              : v === +value;
      });
    const elements = [...orders.values()]
      .filter(test)
      .sort((a, b) => a.modifiedTime - b.modifiedTime || a.id.localeCompare(b.id))
      .map((o) => ({ id: o.id, modifiedTime: o.modifiedTime, paymentState: 'OPEN' }));
    return Response.json({ elements });
  }
  const detail = rest.match(/^\/orders\/([^/]+)$/);
  if (detail && orders.has(detail[1])) return Response.json(orders.get(detail[1]));
  return new Response(null, { status: 404 });
};

const post = (body, headers = {}) =>
  api.POST(
    new Request('https://test/api/clover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://test', ...headers },
      body: JSON.stringify({ companyId: 'pilot', ...body }),
    }),
  );
const status = async (companyId = 'pilot') =>
  (await api.GET(new Request('https://test/api/clover?companyId=' + companyId))).json();
const count = (table, where = '1=1', ...values) =>
  Number(sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...values).n);
const refused = async (response, message, expected = 400) => {
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  if (message) assert.match(data.error, message);
  return data;
};
const sales = () =>
  sql
    .prepare(
      "SELECT DISTINCT external_order_id AS id FROM sales_events WHERE company_id='pilot' AND provider='clover' ORDER BY id",
    )
    .all()
    .map((r) => r.id);

// --- Connected with the café token, nothing imported yet --------------------
assert.equal((await post({ action: 'connectPilotToken' })).status, 200);
const connected = await status();
assert.equal(connected.authKind, 'pilot_token');
assert.equal(connected.syncEnabled, true);
assert.equal(connected.sync, null, 'no starting point until the owner starts');
orders.set('O-EARLIER', paidOrder('O-EARLIER', Date.now() - 30 * 60_000));
calls = [];
assert.deepEqual(await scheduled.runScheduledCloverSync(), { cafes: [] }, 'the check skips it');
await refused(await post({ action: 'sync' }), /disconnected or a sync is already running/);
assert.equal(calls.length, 0, 'nothing is read from Clover before starting');
assert.equal(count('sales_events'), 0);

// --- Who may start ------------------------------------------------------------
globalThis.testUser = null;
assert.equal((await post({ action: 'startImport' })).status, 401);
for (const user of [
  { userId: 'manager', email: 'm@example.test' },
  { userId: 'employee', email: 'e@example.test' },
  { ...owner, level: 'manager' },
  { ...owner, level: 'staff' },
]) {
  globalThis.testUser = user;
  assert.equal((await post({ action: 'startImport' })).status, 403, JSON.stringify(user));
}
globalThis.testUser = { userId: 'stranger', email: 's@example.test' };
assert.equal((await post({ action: 'startImport' })).status, 403, 'not a member');
globalThis.testUser = owner;
assert.equal(
  (await post({ action: 'startImport' }, { 'Sec-Fetch-Site': 'cross-site' })).status,
  403,
);
// Another café, even with the same owner, can't start.
await refused(await post({ companyId: 'other', action: 'startImport' }), /Connect Clover first/);
// Switched off: no start.
globalThis.testEnv = pilotEnv({ PANTRACK_CLOVER_SYNC_ENABLED: 'disabled' });
await refused(await post({ action: 'startImport' }), /switched off on this site/);
globalThis.testEnv = pilotEnv();
assert.equal(count('clover_sync_state'), 0);
assert.equal(count('security_audit', "action='clover.pilot_import_started'"), 0);

// --- Start: from now, once -----------------------------------------------------
const startedBefore = Date.now();
const started = await (await post({ action: 'startImport' })).json();
assert.equal(started.alreadyStarted, false);
const startedAt = Date.parse(started.startedAt);
assert.ok(startedAt >= startedBefore && startedAt <= Date.now());
assert.equal(count('security_audit', "action='clover.pilot_import_started' AND actor='owner'"), 1);
assert.equal(calls.length, 0, 'starting reads nothing from Clover');
const again = await (await post({ action: 'startImport' })).json();
assert.deepEqual(again, { startedAt: started.startedAt, alreadyStarted: true });
assert.equal(count('security_audit', "action='clover.pilot_import_started'"), 1);
const shown = await status();
assert.equal(shown.sync.startedAt, started.startedAt);

// --- Sales after the start come in once; earlier ones stay out ----------------
await new Promise((resolve) => setTimeout(resolve, 20));
orders.set('O-AFTER', paidOrder('O-AFTER', Date.now() - 5));
orders.set('O-OPEN', {
  ...paidOrder('O-OPEN', Date.now() - 4),
  paymentState: 'OPEN',
  payments: { elements: [] },
});
calls = [];
const run = await scheduled.runScheduledCloverSync();
assert.equal(run.cafes.length, 1);
assert.equal(run.cafes[0].companyId, 'pilot');
assert.equal(run.cafes[0].outcome, 'synced', JSON.stringify(run));
assert.deepEqual(sales(), ['O-AFTER'], 'only the paid sale after the start');
assert.ok(
  calls.every((c) => c.method === 'GET'),
  'reads only',
);
assert.ok(
  calls.every((c) => !c.url.pathname.endsWith('/O-EARLIER')),
  'an order before the start is not even read',
);
// The latte isn't linked to a recipe yet, so the sale waits for review.
assert.equal(count('sales_event_states', "company_id='pilot' AND state='held'"), 1);
assert.equal((await status()).sync.heldCount, 1);
// Repeating the check doesn't count it twice.
await scheduled.runScheduledCloverSync();
const now = await (await post({ action: 'sync' })).json();
assert.equal(now.created, 0);
assert.deepEqual(sales(), ['O-AFTER']);

// --- Only the pilot café's own token imports on the live system ---------------
// A connection with Clover sign-in tokens, on the live system, is refused.
const oauth = await encrypt(
  JSON.stringify({
    access_token: 'oauth-access',
    refresh_token: 'oauth-refresh',
    access_token_expiration: Date.now() / 1000 + 3600,
    refresh_token_expiration: Date.now() / 1000 + 86400,
  }),
  'clover:other',
);
sql
  .prepare(
    'INSERT INTO clover_connections(company_id,merchant_id,environment,secret,connected,last_checked,lease_until) VALUES (?,?,?,?,?,?,0)',
  )
  .run('other', 'MERCHANTOTHER1', 'production', oauth, 'now', null);
await refused(await post({ companyId: 'other', action: 'startImport' }), /only for the pilot café/);
// Even with a starting point put there by hand, the check refuses to read it.
sql
  .prepare(
    'INSERT INTO clover_sync_state(company_id,environment,merchant_id,started_at,checkpoint,lease_until) VALUES (?,?,?,?,?,0)',
  )
  .run('other', 'production', 'MERCHANTOTHER1', startedAt, startedAt);
calls = [];
const guarded = await scheduled.runScheduledCloverSync();
const other = guarded.cafes.find((c) => c.companyId === 'other');
assert.equal(other.outcome, 'failed');
assert.match(
  sql.prepare("SELECT last_error FROM clover_sync_state WHERE company_id='other'").get().last_error,
  /only for the pilot café’s own token/,
);
assert.equal(count('sales_events', "company_id='other'"), 0);
assert.ok(
  calls.every((c) => !c.url.pathname.includes('MERCHANTOTHER1')),
  'nothing read for another café',
);
// The pilot token moved to another café: the pilot café stops importing.
globalThis.testEnv = pilotEnv({ CLOVER_PILOT_COMPANY_ID: 'other' });
await refused(await post({ action: 'startImport' }), /only for the pilot café/);
const moved = await scheduled.runScheduledCloverSync();
assert.equal(moved.cafes.find((c) => c.companyId === 'pilot').outcome, 'failed');
globalThis.testEnv = pilotEnv();

// --- Switching import off stops the check, and keeps what came in -------------
globalThis.testEnv = pilotEnv({ PANTRACK_CLOVER_SYNC_ENABLED: 'disabled' });
calls = [];
assert.deepEqual(await scheduled.runScheduledCloverSync(), { skipped: 'sync_disabled', cafes: [] });
await refused(await post({ action: 'sync' }), /sales sync is disabled/);
assert.equal(calls.length, 0);
assert.deepEqual(sales(), ['O-AFTER']);
assert.equal((await status()).syncEnabled, false);

console.log(
  'PASS: Clover pilot import (decision 0018): only the pilot café’s own token on the live system; owners only; nothing read before Start; starts once from now; later paid sales come in once, earlier ones stay out; other cafés and sign-in tokens refused; switching off stops it.',
);
