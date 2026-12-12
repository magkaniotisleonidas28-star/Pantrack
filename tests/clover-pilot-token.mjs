// Clover pilot step P6a (decision 0014): the pilot café's own read-only Clover
// token. Local mocked-provider evidence only; no Clover account is contacted.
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
        const result = sql.prepare(query).run(...v);
        return { ...result, meta: { changes: Number(result.changes) } };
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
      for (const i of s) await i.run();
      sql.exec('COMMIT');
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  },
};

const TOKEN = 'pilot-token-0f3c9a7e-1b2d-4c5e-8f90-a1b2c3d4e5f6',
  NEW_TOKEN = 'pilot-token-rotated-9e8d7c6b-5a4f-3e2d-1c0b-a9b8c7d6e5f4',
  MERCHANT = 'MERCHANTPILOT1',
  API = 'https://api.clover.com';
const pilotEnv = () => ({
  APP_ORIGIN: 'https://test',
  CLOVER_ENVIRONMENT: 'production',
  VENDOR_ENCRYPTION_KEY: btoa('a'.repeat(32)),
  // On: connecting still sets no starting point; only Start does (decision 0018).
  PANTRACK_CLOVER_SYNC_ENABLED: 'enabled',
  CLOVER_PILOT_MERCHANT_TOKEN: TOKEN,
  CLOVER_PILOT_COMPANY_ID: 'pilot',
  CLOVER_PILOT_MERCHANT_ID: MERCHANT,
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
  ['clover', 'src/app/api/clover/route.ts'],
  ['callback', 'src/app/api/clover/callback/route.ts'],
  ['scheduled', 'src/lib/clover-scheduled.ts'],
])
  await build({
    entryPoints: [path],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: '.sites-runtime/clover-pilot-' + name + '.mjs',
    plugins: [plugin],
  });
const api = await import('../.sites-runtime/clover-pilot-clover.mjs'),
  callback = await import('../.sites-runtime/clover-pilot-callback.mjs'),
  scheduled = await import('../.sites-runtime/clover-pilot-scheduled.mjs');

const diagnostics = [];
console.error = (...args) => diagnostics.push(args);

// Fictional Clover orders. The extra customer, employee, card and note fields
// must never reach Pantrack's answer.
const privateFields = {
  customers: { elements: [{ id: 'CUST1', firstName: 'Private', emailAddress: 'p@example.test' }] },
  employee: { id: 'EMP1', name: 'Private Employee' },
  note: 'private note',
};
const orders = {
  'O-MOD': {
    id: 'O-MOD',
    createdTime: Date.now() - 3_600_000,
    modifiedTime: Date.now() - 3_500_000,
    paymentState: 'PAID',
    state: 'locked',
    total: 550,
    ...privateFields,
    lineItems: {
      elements: [
        {
          id: 'L1',
          item: { id: 'LATTE' },
          name: 'Latte',
          price: 450,
          modifications: {
            elements: [{ id: 'M1', modifier: { id: 'OAT' }, name: 'Oat milk', amount: 100 }],
          },
        },
      ],
    },
    payments: {
      elements: [
        {
          id: 'P1',
          result: 'SUCCESS',
          amount: 550,
          tipAmount: 0,
          createdTime: Date.now() - 3_500_000,
          cardTransaction: { last4: '4242', cardholderName: 'Private Holder' },
          tender: { label: 'Credit Card' },
        },
      ],
    },
  },
  'O-CUSTOM': {
    id: 'O-CUSTOM',
    createdTime: Date.now() - 7_200_000,
    modifiedTime: Date.now() - 7_100_000,
    paymentState: 'PAID',
    total: 300,
    lineItems: { elements: [{ id: 'L2', name: 'Custom amount', price: 300 }] },
    payments: { elements: [{ id: 'P2', result: 'SUCCESS', amount: 300, createdTime: 1 }] },
  },
  'O-OPEN': {
    id: 'O-OPEN',
    createdTime: Date.now() - 9_000_000,
    modifiedTime: Date.now() - 8_900_000,
    paymentState: 'OPEN',
    total: 200,
    lineItems: { elements: [{ id: 'L3', item: { id: 'TEA' }, name: 'Tea' }] },
  },
  'O-SWAP': { id: 'NOT-O-SWAP', createdTime: 1, modifiedTime: 1 },
  'O-OLDER': {
    id: 'O-OLDER',
    createdTime: Date.now() - 10_000_000,
    modifiedTime: Date.now() - 9_900_000,
    paymentState: 'PAID',
    total: 450,
    lineItems: { elements: [{ id: 'L4', item: { id: 'LATTE' }, name: 'Latte', price: 450 }] },
    payments: { elements: [{ id: 'P4', result: 'SUCCESS', amount: 450, createdTime: 1 }] },
  },
};
// Clover's live order list shows every order as OPEN, whatever its details say
// (pilot, 2026-12-11), so the check starts from payments. The newest payments,
// as [result, order id]: O-MOD was paid in two parts; a failed payment and one
// with no order are passed over; O-OPEN's details say it isn't paid (changed
// meanwhile); O-OLDEST is past the 5 orders read.
const recentPayments = [
  ['SUCCESS', 'O-MOD'],
  ['SUCCESS', 'O-MOD'],
  ['FAIL', 'O-UNPAID'],
  ['SUCCESS', undefined],
  ['SUCCESS', 'O-CUSTOM'],
  ['SUCCESS', 'O-OPEN'],
  ['SUCCESS', 'O-SWAP'],
  ['SUCCESS', 'bad id!'],
  ['SUCCESS', 'O-OLDER'],
  ['SUCCESS', 'O-OLDEST'],
];

let calls = [];
const working = (url) => {
  const path = url.pathname;
  if (path === '/oauth/v2/token')
    return Response.json({
      access_token: 'oauth-access',
      refresh_token: 'oauth-refresh',
      access_token_expiration: Date.now() / 1000 + 1,
      refresh_token_expiration: Date.now() / 1000 + 3600,
    });
  if (path === '/oauth/v2/refresh')
    return Response.json({
      access_token: 'oauth-renewed',
      refresh_token: 'oauth-renewed-refresh',
      access_token_expiration: Date.now() / 1000 + 3600,
      refresh_token_expiration: Date.now() / 1000 + 86400,
    });
  const merchant = path.match(/^\/v3\/merchants\/([^/]+)(\/.*)?$/);
  if (!merchant) return new Response(null, { status: 404 });
  const [, id, rest = ''] = merchant;
  if (!rest) return Response.json({ id, name: 'Pilot Cafe', owner: { email: 'private' } });
  if (rest === '/orders' && url.searchParams.get('limit') === '1') return Response.json({ elements: [] });
  if (rest === '/payments' && url.searchParams.get('limit') !== '1')
    return Response.json({
      elements: recentPayments.map(([result, orderId], i) => ({
        id: 'PAY' + i,
        result,
        amount: 100,
        ...(orderId ? { order: { id: orderId } } : {}),
      })),
    });
  if (rest === '/items' || rest === '/payments')
    return Response.json({ elements: url.searchParams.get('limit') === '1' ? [] : [{ id: 'LATTE', name: 'Latte' }] });
  // Clover's live system refuses this filter (pilot, 2026-12-11).
  if (url.searchParams.getAll('filter').some((f) => f.startsWith('paymentState')))
    return Response.json(
      { message: 'Cannot filter on field paymentState.  Supported fields: createdTime,modifiedTime,state' },
      { status: 400 },
    );
  if (rest === '/orders')
    return Response.json({
      elements: Object.keys(orders).map((oid) => ({ id: oid, paymentState: 'OPEN', total: 1 })),
    });
  const order = rest.match(/^\/orders\/([^/]+)$/);
  if (order && orders[order[1]]) return Response.json(orders[order[1]]);
  return new Response(null, { status: 404 });
};
let clover = working;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  calls.push({
    url,
    method: (init.method || 'GET').toUpperCase(),
    auth: new Headers(init.headers).get('Authorization'),
  });
  assert.equal(init.redirect, 'manual');
  return clover(url, init);
};

const post = (body, headers = {}) =>
  api.POST(
    new Request('https://test/api/clover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://test', ...headers },
      body: JSON.stringify({ companyId: 'pilot', ...body }),
    }),
  );
const status = (companyId = 'pilot') =>
  api.GET(new Request('https://test/api/clover?companyId=' + companyId));
const count = (table, where = '1=1', ...values) =>
  Number(sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...values).n);
const connection = () =>
  sql.prepare('SELECT * FROM clover_connections WHERE company_id=?').get('pilot');
const stockTables = ['sales_events', 'sales_event_states', 'inventory_events', 'clover_sync_state'];
const stockSnapshot = () => Object.fromEntries(stockTables.map((t) => [t, count(t)]));
const noToken = (value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  assert.ok(!text.includes(TOKEN) && !text.includes(NEW_TOKEN), 'token leaked: ' + text);
};
async function expectRefused(response, message, expectedStatus = 400) {
  const data = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(data));
  if (message) assert.match(data.error, message);
  noToken(data);
  return data;
}
const onlyGets = (list) => {
  for (const call of list) {
    assert.equal(call.method, 'GET', call.url.href);
    assert.equal(call.url.origin, API);
    assert.ok(!call.url.pathname.startsWith('/oauth/'), call.url.href);
  }
};

// --- Before connecting ---------------------------------------------------
const before = await (await status()).json();
assert.equal(before.connected, false);
assert.equal(before.authKind, null);
assert.equal(before.pilotTokenAvailable, true);
assert.equal(before.ready, false, 'no live Clover app is set up on the pilot');
noToken(before);
// Company isolation: another café, even with the same owner, can't see or use it.
assert.equal((await (await status('other')).json()).pilotTokenAvailable, false);
await expectRefused(await post({ companyId: 'other', action: 'connectPilotToken' }), /isn’t available/);
await expectRefused(await post({ companyId: 'other', action: 'checkRecentOrders' }), /Connect Clover first/);
assert.equal(calls.length, 0);

// --- Who may use it ------------------------------------------------------
globalThis.testUser = null;
assert.equal((await post({ action: 'connectPilotToken' })).status, 401);
assert.equal((await post({ action: 'checkRecentOrders' })).status, 401);
for (const user of [
  { userId: 'manager', email: 'm@example.test' },
  { userId: 'employee', email: 'e@example.test' },
  { ...owner, level: 'manager' },
  { ...owner, level: 'staff' },
]) {
  globalThis.testUser = user;
  assert.equal((await post({ action: 'connectPilotToken' })).status, 403);
  assert.equal((await post({ action: 'checkRecentOrders' })).status, 403);
  assert.equal((await status()).status, 403);
}
globalThis.testUser = owner;
assert.equal((await post({ action: 'connectPilotToken' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
assert.equal((await post({ action: 'connectPilotToken' }, { Origin: 'https://evil.example' })).status, 403);
assert.equal(calls.length, 0);
assert.equal(count('clover_connections'), 0);

// --- Wrong merchant, missing permissions, Clover failures ------------------
const failing = async (fail, message) => {
  calls = [];
  clover = (url, init) => fail(url) ?? working(url, init);
  await expectRefused(await post({ action: 'connectPilotToken' }), message);
  clover = working;
  assert.equal(count('clover_connections'), 0);
  assert.equal(count('security_audit', "action='clover.pilot_token_verified'"), 0);
  onlyGets(calls);
  for (const call of calls) assert.equal(call.auth, 'Bearer ' + TOKEN);
};
const isMerchant = (url) => url.pathname === '/v3/merchants/' + MERCHANT;
await failing((u) => (isMerchant(u) ? new Response(null, { status: 401 }) : null), /can’t read the expected Clover account/);
await failing((u) => (isMerchant(u) ? new Response(null, { status: 403 }) : null), /can’t read the expected Clover account/);
await failing((u) => (isMerchant(u) ? Response.json({ id: 'SOMEONE-ELSE' }) : null), /can’t read the expected Clover account/);
for (const [path, what] of [
  ['/orders', 'Orders'],
  ['/items', 'Inventory'],
  ['/payments', 'Payments'],
])
  await failing(
    (u) => (u.pathname.endsWith(path) ? new Response(null, { status: 403 }) : null),
    new RegExp('missing read access to ' + what),
  );
await failing((u) => (isMerchant(u) ? new Response(null, { status: 429 }) : null), /Clover is busy/);
await failing((u) => (isMerchant(u) ? new Response(null, { status: 503 }) : null), /could not complete/);
await failing(
  (u) => (isMerchant(u) ? new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }) : null),
  /could not complete/,
);
await failing((u) => (isMerchant(u) ? new Response('not json ' + TOKEN) : null), /unexpected details/);
await failing((u) => (isMerchant(u) ? Response.json({ elements: [] }) : null), /unexpected details/);
await failing((u) => {
  if (isMerchant(u)) throw new TypeError('network failure with ' + TOKEN);
}, /could not reach Clover/);
await failing((u) => {
  if (isMerchant(u)) throw new DOMException('timed out', 'TimeoutError');
}, /could not reach Clover/);

// --- Connecting ---------------------------------------------------------
calls = [];
const connected = await post({ action: 'connectPilotToken' });
const connectedData = await connected.json();
assert.equal(connected.status, 200, JSON.stringify(connectedData));
assert.deepEqual(connectedData, { merchantId: MERCHANT });
assert.equal(calls.length, 4, 'merchant plus one read each of orders, items and payments');
onlyGets(calls);
const saved = connection();
assert.equal(saved.environment, 'production');
assert.equal(saved.merchant_id, MERCHANT);
noToken(saved.secret);
assert.equal(count('clover_sync_state'), 0, 'no sales starting point is set');
assert.equal(count('security_audit', "company_id='pilot' AND action='clover.pilot_token_verified'"), 1);
const after = await (await status()).json();
assert.equal(after.connected, true);
assert.equal(after.authKind, 'pilot_token');
assert.equal(after.merchantId, MERCHANT);
assert.equal(after.accessTokenExpiresAt, undefined);
assert.equal(after.sync, null);
// Import is allowed for the pilot token (decision 0018), but nothing starts until the owner chooses.
assert.equal(after.syncEnabled, true);
noToken(after);

// Existing Clover reads (the menu) use the café token, with no refresh.
calls = [];
const menu = await post({ action: 'menu' });
assert.equal(menu.status, 200);
assert.deepEqual((await menu.json()).items, [{ id: 'LATTE', name: 'Latte' }]);
onlyGets(calls);
assert.equal(calls[0].auth, 'Bearer ' + TOKEN);

// --- Recent paid orders: read only --------------------------------------
const stockBefore = stockSnapshot();
calls = [];
const checked = await post({ action: 'checkRecentOrders' });
const report = await checked.json();
assert.equal(checked.status, 200, JSON.stringify(report));
onlyGets(calls);
assert.equal(calls.length, 1 + 5, 'one payments list and one detail for each of 5 orders');
const list = calls[0].url;
assert.equal(list.pathname, `/v3/merchants/${MERCHANT}/payments`);
assert.deepEqual(list.searchParams.getAll('filter'), [], 'Clover refuses a payment-state filter');
assert.equal(list.searchParams.get('orderBy'), 'createdTime DESC');
assert.equal(list.searchParams.get('limit'), '20');
assert.deepEqual(
  calls.slice(1).map((c) => c.url.pathname),
  ['O-MOD', 'O-CUSTOM', 'O-OPEN', 'O-SWAP', 'O-OLDER'].map(
    (oid) => `/v3/merchants/${MERCHANT}/orders/${oid}`,
  ),
  'the orders of successful payments, newest first, each once, at most 5',
);
for (const detail of calls.slice(1))
  assert.equal(detail.url.searchParams.get('expand'), 'lineItems,lineItems.modifications,payments,refunds');
assert.equal(report.merchantId, MERCHANT);
assert.deepEqual(
  report.orders.map((o) => [o.id, o.reading.kind, o.reading.reason]),
  [
    ['O-MOD', 'sale', undefined],
    ['O-CUSTOM', 'pause', 'clover_custom_amount'],
    ['O-OPEN', 'skip', undefined],
    ['O-SWAP', 'pause', 'clover_unreadable_order'],
    ['O-OLDER', 'sale', undefined],
  ],
);
const latte = report.orders[0];
assert.equal(latte.paymentState, 'PAID');
assert.equal(latte.total, 550);
assert.deepEqual(latte.lines, [
  {
    id: 'L1',
    itemId: 'LATTE',
    name: 'Latte',
    unitQty: null,
    price: 450,
    modifiers: [{ id: 'OAT', name: 'Oat milk', amount: 100 }],
  },
]);
assert.deepEqual(
  latte.payments.map((p) => [p.id, p.result, p.amount]),
  [['P1', 'SUCCESS', 550]],
);
const reportText = JSON.stringify(report);
for (const hidden of ['Private', 'p@example.test', 'EMP1', 'CUST1', 'private note', '4242', 'Credit Card'])
  assert.ok(!reportText.includes(hidden), 'leaked ' + hidden);
noToken(report);
assert.deepEqual(stockSnapshot(), stockBefore, 'no sale recorded and no stock changed');

// --- A changed, removed or misdirected token stops reads before Clover ----
const expectStopped = async () => {
  calls = [];
  await expectRefused(await post({ action: 'checkRecentOrders' }), /changed or is switched off/);
  await expectRefused(await post({ action: 'menu' }), /changed or is switched off/);
  assert.equal(calls.length, 0);
  assert.equal(count('clover_access_removals'), 0);
};
sql
  .prepare('INSERT INTO clover_item_mappings VALUES (?,?,?,?,?)')
  .run('pilot', 'production', MERCHANT, 'LATTE', 'recipe-latte');
testEnv.CLOVER_PILOT_MERCHANT_TOKEN = NEW_TOKEN;
await expectStopped();
delete testEnv.CLOVER_PILOT_MERCHANT_TOKEN;
await expectStopped();
assert.equal((await (await status()).json()).pilotTokenAvailable, false);
globalThis.testEnv = { ...pilotEnv(), CLOVER_PILOT_COMPANY_ID: 'other' };
await expectStopped();
globalThis.testEnv = { ...pilotEnv(), CLOVER_PILOT_MERCHANT_ID: 'MERCHANTPILOT2' };
await expectStopped();
// Pointing the token at another café can't move this merchant there.
globalThis.testEnv = { ...pilotEnv(), CLOVER_PILOT_COMPANY_ID: 'other' };
calls = [];
await expectRefused(await post({ companyId: 'other', action: 'connectPilotToken' }), /already connected to another company/);
assert.equal(calls.length, 0);
// The token method is for Clover's live system on the pilot site only.
globalThis.testEnv = { ...pilotEnv(), CLOVER_ENVIRONMENT: 'sandbox' };
assert.equal((await (await status()).json()).pilotTokenAvailable, false);
await expectRefused(await post({ action: 'connectPilotToken' }), /isn’t available/);
// Rotation: the owner verifies the new token, and recipe links are kept.
globalThis.testEnv = { ...pilotEnv(), CLOVER_PILOT_MERCHANT_TOKEN: NEW_TOKEN };
const oldSecret = connection().secret;
calls = [];
assert.equal((await post({ action: 'connectPilotToken' })).status, 200);
assert.ok(calls.every((c) => c.auth === 'Bearer ' + NEW_TOKEN));
assert.notEqual(connection().secret, oldSecret);
assert.equal(count('clover_item_mappings', "company_id='pilot'"), 1);
assert.equal(count('clover_sync_state'), 0);
assert.equal((await post({ action: 'checkRecentOrders' })).status, 200);

// --- A token the café deleted in Clover ------------------------------------
clover = (url, init) =>
  url.pathname.startsWith('/v3/') ? new Response(null, { status: 401 }) : working(url, init);
await expectRefused(await post({ action: 'checkRecentOrders' }), /Clover access was removed/);
assert.equal(
  sql.prepare('SELECT reason FROM clover_access_removals WHERE company_id=?').get('pilot').reason,
  'access_refused',
);
assert.equal((await (await status()).json()).accessRemoved.reason, 'access_refused');
clover = working;
assert.equal((await post({ action: 'connectPilotToken' })).status, 200);
assert.equal(count('clover_access_removals'), 0, 'a verified token clears the notice');

// --- No import without a starting point (decision 0018) ----------------------
calls = [];
assert.deepEqual(await scheduled.runScheduledCloverSync(), { cafes: [] });
await expectRefused(await post({ action: 'sync' }), /disconnected or a sync is already running/);
assert.equal(calls.length, 0);
assert.deepEqual(stockSnapshot(), stockBefore);

// --- Clover sign-in (OAuth) is unchanged and replaces the pilot token --------
globalThis.testEnv = {
  ...pilotEnv(),
  CLOVER_PILOT_MERCHANT_TOKEN: NEW_TOKEN,
  CLOVER_CLIENT_ID: 'live-app',
  CLOVER_CLIENT_SECRET: 'live-secret',
};
const start = await post({ action: 'connect' }),
  startUrl = new URL((await start.json()).url),
  cookie = start.headers.get('Set-Cookie').split(';')[0];
assert.equal(startUrl.host, 'www.clover.com');
const back = await callback.GET(
  new Request(
    `https://test/api/clover/callback?code=code&merchant_id=${MERCHANT}&state=${startUrl.searchParams.get('state')}`,
    { headers: { cookie } },
  ),
);
assert.equal(new URL(back.headers.get('Location')).searchParams.get('clover'), 'connected');
const upgraded = await (await status()).json();
assert.equal(upgraded.authKind, 'oauth');
assert.ok(Date.parse(upgraded.accessTokenExpiresAt) > 0);
assert.equal(count('clover_item_mappings', "company_id='pilot'"), 1, 'recipe links kept');
// A saved Clover sign-in connection is never replaced by the café token.
calls = [];
await expectRefused(await post({ action: 'connectPilotToken' }), /connected through Clover sign-in/);
await expectRefused(await post({ action: 'checkRecentOrders' }), /own Clover token/);
assert.equal(calls.length, 0);
// The OAuth connection still refreshes and never uses the café token.
calls = [];
assert.equal((await post({ action: 'menu' })).status, 200);
assert.ok(calls.some((c) => c.url.pathname === '/oauth/v2/refresh'));
assert.ok(calls.every((c) => c.auth !== 'Bearer ' + NEW_TOKEN));

// --- Disconnect ---------------------------------------------------------------
assert.equal((await post({ action: 'disconnect' })).status, 200);
assert.equal(count('clover_connections'), 0);
calls = [];
await expectRefused(await post({ action: 'checkRecentOrders' }), /Connect Clover first/);
assert.equal(calls.length, 0);
assert.equal(count('clover_item_mappings', "company_id='pilot'"), 1, 'links kept after disconnect');

for (const entry of diagnostics) noToken(entry.map(String).join(' '));
console.log(
  'PASS: Clover P6a — the pilot café’s own token connects only its café, checks merchant and read access, reads 5 recent paid orders without recording anything, stops on a changed or deleted token, keeps sync off and leaves Clover sign-in unchanged.',
);
