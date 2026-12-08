import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import { entries, LocalD1 } from './helpers/supplier-simulation.mjs';

const origin = 'https://pantrack.example.test';
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const email = (company) => `owner-${company}@example.test`;
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const { tag } of entries) sql.exec(readFileSync(`drizzle/${tag}.sql`, 'utf8'));
const db = new LocalD1(sql);
const prepare = db.prepare.bind(db);
let beforeAuthorize;
db.prepare = (query) => {
  if (query.includes("reason='request_authorized'") && beforeAuthorize) {
    const change = beforeAuthorize;
    beforeAuthorize = null;
    change();
  }
  return prepare(query);
};

globalThis.summaryFixture = {
  env: {
    DB: db,
    APP_ORIGIN: origin,
    PANTRACK_EXACT_INVENTORY_PREVIEW: 'enabled',
    PANTRACK_STOCK_SUMMARY_SEND: 'enabled',
    STOCK_SUMMARY_RESEND_API_KEY: 're_fictional',
    STOCK_SUMMARY_FROM: 'stock-alerts@example.test',
    SUPABASE_URL: 'https://fictional.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'fictional',
  },
  user: null,
  clover: 0,
};
const { env } = globalThis.summaryFixture;
const fixtures = {
  'cloudflare:workers': 'export const env=globalThis.summaryFixture.env;',
  '@/lib/chatgpt-auth': 'export const getChatGPTUser=async()=>globalThis.summaryFixture.user;',
  'vinext/server/fetch-handler': 'export default {};',
  './lib/clover-scheduled':
    'export async function runScheduledCloverSync(){globalThis.summaryFixture.clover++; return { cafes: [] };}',
};
await build({
  stdin: {
    contents: `
    export { default as worker } from './src/worker.ts';
    export { GET, POST } from './src/app/api/stock-summary/route.ts';
    export { D1InventoryManagementService } from './src/lib/d1-inventory-management';
  `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/stock-summary-check.mjs',
  plugins: [
    {
      name: 'stock-summary-fixtures',
      setup(builder) {
        builder.onResolve(
          {
            filter:
              /^(cloudflare:workers|@\/lib\/chatgpt-auth|vinext\/server\/fetch-handler|\.\/lib\/clover-scheduled)$/,
          },
          ({ path }) => ({ path, namespace: 'fixture' }),
        );
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents: fixtures[path],
        }));
      },
    },
  ],
});
const { worker, GET, POST, D1InventoryManagementService } =
  await import('../.sites-runtime/stock-summary-check.mjs');
const realNow = Date.now;
const realFetch = globalThis.fetch;
const realLog = console.log;
const logs = [];
let provider;
let providerUser = owner;
let now = Date.parse('2026-12-07T18:00:00Z');
const requests = [];
const sent = new Map();
Date.now = () => now;
console.log = (message) => logs.push(message);
globalThis.fetch = async (url, init) => {
  if (url === 'https://fictional.supabase.co/auth/v1/token?grant_type=password') {
    const body = JSON.parse(init.body);
    return body.password === 'fictional-password' &&
      body.email === globalThis.summaryFixture.user.email
      ? Response.json({ access_token: 'fictional-access-token' })
      : Response.json({}, { status: 400 });
  }
  if (url === 'https://fictional.supabase.co/auth/v1/user') {
    return Response.json({
      id: providerUser,
      email: globalThis.summaryFixture.user.email,
      email_confirmed_at: '2026-01-01',
    });
  }
  assert.equal(url, 'https://api.resend.com/emails', 'All network traffic is intercepted');
  assert.equal(init.redirect, 'manual');
  assert.ok(init.signal);
  const key = init.headers['Idempotency-Key'];
  const row = sql.prepare('SELECT * FROM stock_summary_receipts WHERE id=?').get(key.split('/')[1]);
  assert.equal(row.outcome, 'pending');
  assert.ok(
    row.claim_id && row.last_attempt_at && row.payload,
    'Authorize and freeze before handoff',
  );
  assert.equal(JSON.parse(row.payload).payload, init.body);
  const mail = JSON.parse(init.body);
  requests.push({ key, mail, body: init.body, at: now, company: row.company_id });
  if (provider) return provider(key, init.body);
  const prior = sent.get(key);
  if (prior) assert.equal(init.body, prior.body);
  const id = prior?.id ?? crypto.randomUUID();
  sent.set(key, { id, body: init.body });
  return Response.json({ id });
};

const timestamp = (time) => Date.parse(time);
const summaryCron = '*/15 * * * *';
function dispatch(time, scheduled = time, cron = summaryCron) {
  now = timestamp(time);
  const work = [];
  worker.scheduled({ cron, scheduledTime: timestamp(scheduled) }, env, {
    waitUntil: (p) => work.push(p),
  });
  return Promise.all(work);
}
const useOwner = (company, level = 'owner', id = owner) => {
  globalThis.summaryFixture.user = {
    userId: id,
    email: email(company),
    level,
    sessionEpoch: 0,
    deviceId: 'fictional-device',
    deviceCompanyId: company,
  };
};
const get = (company = 'juniper') =>
  GET(new Request(origin + '/api/stock-summary?companyId=' + company));
const post = (body, requestOrigin = origin) =>
  POST(
    new Request(origin + '/api/stock-summary', {
      method: 'POST',
      headers: { origin: requestOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
const consent = (
  company,
  expectedVersion,
  enabled,
  expectedZoneVersion = 1,
  expectedEmail = email(company),
) =>
  post({
    companyId: company,
    action: 'set_consent',
    expectedVersion,
    enabled,
    expectedZoneVersion,
    expectedEmail,
  });
const changeZone = (timeZone, expectedVersion, password = 'fictional-password') =>
  post({ companyId: 'juniper', action: 'set_time_zone', expectedVersion, timeZone, password });
const receipt = (company, date) =>
  sql
    .prepare('SELECT * FROM stock_summary_receipts WHERE company_id=? AND local_date=?')
    .get(company, date);
const outcome = (company, date, expected, attempts) => {
  const row = receipt(company, date);
  assert.equal(row?.outcome, expected, JSON.stringify(row));
  assert.equal(row.attempts, attempts);
  if (expected !== 'pending') {
    assert.equal(row.payload, null);
    assert.equal(row.claim_id, null);
  }
  return row;
};
const ok = async (response, status = 200) => {
  const reply = await response;
  const text = await reply.text();
  assert.equal(reply.status, status, text);
  return JSON.parse(text);
};
const seedCompany = (company, id, zone) => {
  sql.prepare('INSERT INTO companies VALUES(?,?,?)').run(company, company, '2026-11-01');
  sql.prepare("INSERT INTO memberships VALUES(?,?,'owner')").run(id, company);
  sql.prepare('INSERT INTO auth_users(id,email,verified_at) VALUES(?,?,1)').run(id, email(company));
  if (zone) seedZone(company, id, zone, 1, '2026-11-01T00:00:00.000Z');
};
const seedZone = (company, id, zone, version, at = new Date(now).toISOString()) =>
  sql
    .prepare('INSERT INTO company_time_zones VALUES(?,?,?,?,?,?,?)')
    .run(company, version, zone, id, at, crypto.randomUUID(), 'stock-summary-fixture');
const setup = async (company, product, name, report = false) => {
  sql
    .prepare('INSERT INTO products VALUES(?,?,?)')
    .run(company, product, JSON.stringify({ name, price: 987654 }));
  await stock.configure({
    companyId: company,
    actor: owner,
    productId: product,
    operationId: 'setup-' + product,
    stockUnit: { kind: 'curated', id: 'each' },
    purchaseUnitLabel: 'case',
    purchaseAmount: '12',
    openingAmount: '100',
    effectiveAt: stockAt.toISOString(),
  });
  if (report) addReport(company, product);
};
const addReport = (company, product) =>
  sql
    .prepare(
      "INSERT INTO run_out_reports VALUES(?,?,?,'reporter','reporter@example.test','private name',?)",
    )
    .run(company, crypto.randomUUID(), product, '2026-12-07T11:00:00.000Z');
const stockDate = (day, hour = 0) => new Date(Date.UTC(2026, 10, 17 + day, hour));
let stockAt = stockDate(0);
const stock = new D1InventoryManagementService(db, { clock: { now: () => stockAt } });
function stockAction(action, product, amount, day, hour) {
  const { version } = sql
    .prepare(
      "SELECT version FROM inventory_balances_exact WHERE company_id='juniper' AND product_id=?",
    )
    .get(product);
  stockAt = stockDate(day, hour);
  const input = {
    companyId: 'juniper',
    actor: owner,
    productId: product,
    operationId: crypto.randomUUID(),
    expectedVersion: version,
    amount: String(amount),
    unitId: 'each',
    effectiveAt: stockAt.toISOString(),
    note: '',
  };
  return action === 'count'
    ? stock.recordCount(input)
    : stock.recordMovement({ ...input, action: 'use' });
}

try {
  seedCompany('juniper', owner);
  seedCompany('birch', other, 'America/Los_Angeles');
  seedCompany('quiet', 'quiet-owner', 'America/New_York');
  await ok(get(), 401);
  await ok(consent('juniper', 0, true), 401);
  useOwner('birch', 'owner', other);
  await ok(get(), 403);
  await ok(consent('juniper', 0, true), 403);
  for (const level of ['staff', 'manager']) {
    useOwner('juniper', level);
    await ok(get(), 403);
    await ok(consent('juniper', 0, true), 403);
    await ok(changeZone('America/New_York', 0), 403);
  }
  useOwner('juniper');
  assert.deepEqual(await ok(get()), {
    version: 0,
    enabled: false,
    needsConfirmation: false,
    ownerEmail: email('juniper'),
    timeZone: null,
    sendingAvailable: true,
    lastCheck: null,
  });
  await ok(consent('juniper', 0, true), 409);
  await ok(changeZone('Mars/Base', 0), 400);
  await ok(changeZone('America/New_York', 0, ''), 400);
  await ok(changeZone('America/New_York', 0, 'wrong'), 403);
  providerUser = other;
  await ok(changeZone('America/New_York', 0), 403);
  providerUser = owner;
  assert.equal((await ok(changeZone('America/New_York', 0))).timeZone.version, 1);
  await ok(changeZone('UTC', 0), 409);
  await ok(
    post(
      { companyId: 'juniper', action: 'set_consent', enabled: true, expectedVersion: 0 },
      'https://cross-origin.example.test',
    ),
    403,
  );
  await ok(consent('juniper', 0, true, 1, email('old')), 409);
  const saves = await Promise.all([consent('juniper', 0, true), consent('juniper', 0, true)]);
  assert.deepEqual(saves.map((reply) => reply.status).sort(), [200, 409]);
  useOwner('birch', 'owner', other);
  await ok(consent('birch', 0, true));
  useOwner('quiet', 'owner', 'quiet-owner');
  await ok(consent('quiet', 0, true));

  for (const [id, name] of [
    ['milk', 'Whole milk'],
    ['beans', 'Coffee beans'],
    ['sugar', 'Sugar'],
    ['cups', 'Cups'],
  ])
    await setup('juniper', id, name);
  for (const [id, name] of [
    ['tea', 'Tea <decaf>'],
    ['syrup', 'Vanilla syrup'],
    ['cocoa', 'Cocoa'],
  ])
    await setup('juniper', id, name, true);
  stockAt = stockDate(0);
  await setup('birch', 'milk', 'Birch oat milk', true);
  for (const product of ['milk', 'beans', 'sugar']) {
    for (let day = 0; day < 20; day++) {
      if (day === 10) await stockAction('count', product, 70, day);
      await stockAction('use', product, 2, day, 12);
    }
    await stockAction('count', product, 40, 20);
    await stockAction('use', product, product === 'milk' ? 38 : 33, 20, 12);
  }
  sql
    .prepare("INSERT INTO purchasing_suppliers VALUES('juniper','dairy',1,'active','Dairy','t')")
    .run();
  sql.prepare("INSERT INTO purchasing_supplier_versions VALUES('juniper','dairy',1,?)").run(
    JSON.stringify({
      companyId: 'juniper',
      id: 'dairy',
      version: 1,
      status: 'active',
      profile: { name: 'Dairy', deliveryRhythm: { orderEveryDays: 7, deliveryDays: 2 } },
    }),
  );
  for (const product of ['milk', 'beans', 'sugar'])
    sql
      .prepare(
        "INSERT INTO purchasing_mappings VALUES('juniper',?,1,'active','dairy','acct','loc',?,?,'t')",
      )
      .run(product, product, product);

  await dispatch('2026-12-08T12:00:00Z', undefined, '*/10 * * * *');
  await dispatch('2026-12-08T12:00:00Z', undefined, '*/5 * * * *');
  assert.equal(globalThis.summaryFixture.clover, 1);
  assert.equal(requests.length, 0);
  await dispatch('2026-12-08T11:59:59Z');
  assert.equal(requests.length, 0, 'Actual local time controls start');

  // The first provider call accepts the exact payload, then loses the reply.
  provider = (key, body) => {
    sent.set(key, { body, id: 'juniper-fake-accepted' });
    throw new DOMException('request timed out after acceptance', 'TimeoutError');
  };
  await Promise.all([dispatch('2026-12-08T12:00:00Z'), dispatch('2026-12-08T12:00:00Z')]);
  assert.equal(requests.length, 1, 'Overlapping real dispatch claims produce one attempt');
  const first = requests[0];
  const lines = first.mail.text.split('\n');
  assert.deepEqual(first.mail.to, [email('juniper')]);
  assert.ok(lines.slice(0, 3).every((line) => line.startsWith('Ran out · ')));
  assert.equal(lines[3], 'Urgent · Whole milk will probably run out by Tue, Dec 8.');
  assert.equal(lines[4], 'Running low · Coffee beans will probably run out by Thu, Dec 10.');
  assert.equal(lines[5], '1 additional alert on Home.');
  assert.equal(lines[6], 'No forecast yet for 1 stocked product.');
  assert.match(first.mail.html, /Tea &lt;decaf&gt;/);
  assert.match(
    first.mail.html,
    /href="https:\/\/pantrack\.example\.test\/\?company=juniper">Open Pantrack Home/,
  );
  assert.doesNotMatch(first.body, /987654|reporter@example\.test|private name|Birch oat milk/);
  outcome('juniper', '2026-12-08', 'pending', 1);
  outcome('quiet', '2026-12-08', 'no_alerts', 0);
  await dispatch('2026-12-08T12:10:00Z', '2026-12-08T12:00:00Z');
  assert.equal(requests.length, 1, 'No repeat on the same event');
  sql
    .prepare(
      "UPDATE products SET data=json_set(data,'$.name','Changed milk') WHERE owner='juniper' AND id='milk'",
    )
    .run();
  provider = null;
  await dispatch('2026-12-08T12:15:00Z');
  assert.equal(requests[1].body, first.body);
  assert.equal(requests[1].key, first.key);
  assert.equal(outcome('juniper', '2026-12-08', 'accepted', 2).message_id, 'juniper-fake-accepted');
  assert.equal(sent.size, 1, 'Only one fake acceptance');
  await setup('quiet', 'tea', 'Late quiet tea', true);
  await dispatch('2026-12-08T12:30:00Z');
  assert.equal(requests.length, 2, 'A completed quiet check stays closed');
  await dispatch('2026-12-08T15:17:00Z', '2026-12-08T14:45:00Z');
  assert.deepEqual(requests[2].mail.to, [email('birch')]);
  assert.match(requests[2].mail.text, /Birch oat milk/);
  assert.doesNotMatch(requests[2].mail.text, /Whole milk|Cocoa/);
  outcome('birch', '2026-12-08', 'accepted', 1);

  // Keep the follow-up cases scoped to a single café.
  env.PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY = 'juniper';
  env.PANTRACK_STOCK_SUMMARY_TRIAL_INBOX = email('juniper');
  useOwner('juniper');
  const view = await ok(get());
  assert.deepEqual(view.lastCheck, {
    reference: receipt('juniper', '2026-12-08').id,
    date: '2026-12-08',
    outcome: 'accepted',
  });
  await dispatch('2026-12-09T13:30:00Z', '2026-12-09T12:00:00Z');
  assert.equal(
    receipt('juniper', '2026-12-09'),
    undefined,
    'At cutoff, no missed-morning catch-up',
  );
  // Bounded retries, failure, pause and opt-out around authorization.
  provider = () => Response.json({ error: 'redacted fake failure' }, { status: 503 });
  for (const minute of ['00', '15', '30', '45']) await dispatch(`2026-12-10T12:${minute}:00Z`);
  outcome('juniper', '2026-12-10', 'held', 3);
  provider = () => Response.json({ error: 'redacted fake rejection' }, { status: 422 });
  await dispatch('2026-12-11T12:00:00Z');
  outcome('juniper', '2026-12-11', 'failed', 1);
  provider = () => Response.json({}, { status: 429 });
  for (const minute of ['00', '15', '30']) await dispatch(`2026-12-12T12:${minute}:00Z`);
  outcome('juniper', '2026-12-12', 'failed', 3);
  provider = () => Promise.reject(new Error('acceptance unknown'));
  await dispatch('2026-12-13T12:00:00Z');
  env.PANTRACK_STOCK_SUMMARY_SEND = 'disabled';
  await dispatch('2026-12-13T12:15:00Z');
  assert.equal(outcome('juniper', '2026-12-13', 'held', 1).reason, 'sending_paused');
  await dispatch('2026-12-14T12:00:00Z');
  assert.equal(receipt('juniper', '2026-12-14'), undefined);
  env.PANTRACK_STOCK_SUMMARY_SEND = 'enabled';
  await dispatch('2026-12-15T12:00:00Z');
  await ok(consent('juniper', 1, false));
  await dispatch('2026-12-15T12:15:00Z');
  assert.equal(outcome('juniper', '2026-12-15', 'held', 1).reason, 'consent_changed');
  await dispatch('2026-12-16T12:00:00Z');
  assert.equal(receipt('juniper', '2026-12-16'), undefined, 'Saved opt-out stops all new checks');
  await ok(consent('juniper', 2, true));
  const inject = () =>
    sql
      .prepare('UPDATE stock_summary_settings SET enabled=0,version=version+1 WHERE company_id=?')
      .run('juniper');
  beforeAuthorize = inject;
  await dispatch('2026-12-17T12:00:00Z');
  await dispatch('2026-12-17T12:15:00Z');
  outcome('juniper', '2026-12-17', 'skipped', 0);
  await ok(consent('juniper', 4, true));
  await dispatch('2026-12-18T12:00:00Z');
  sql.prepare('UPDATE auth_users SET email=? WHERE id=?').run('replacement@example.test', owner);
  await dispatch('2026-12-18T12:15:00Z');
  outcome('juniper', '2026-12-18', 'held', 1);
  sql.prepare('UPDATE auth_users SET email=? WHERE id=?').run(email('juniper'), owner);
  assert.equal(
    (await ok(get())).needsConfirmation,
    true,
    'Restoring address keeps consent invalidated',
  );
  await dispatch('2026-12-19T12:00:00Z');
  assert.equal(receipt('juniper', '2026-12-19'), undefined);
  await ok(consent('juniper', 6, true));
  sql.prepare("INSERT INTO memberships VALUES('extra-owner','juniper','owner')").run();
  assert.equal((await ok(get())).ownerEmail, null);
  await ok(consent('juniper', 8, true), 409);
  sql.prepare("DELETE FROM memberships WHERE company_id='juniper' AND user_id='extra-owner'").run();
  assert.equal(
    (await ok(get())).needsConfirmation,
    true,
    'Resolving ambiguity requires consent again',
  );
  await ok(consent('juniper', 8, true));

  // Changing the shared zone during a checked date never reopens the date.
  provider = null;
  await dispatch('2026-12-20T12:00:00Z');
  outcome('juniper', '2026-12-20', 'accepted', 1);
  seedZone('juniper', owner, 'America/Chicago', 2);
  await dispatch('2026-12-20T13:00:00Z');
  outcome('juniper', '2026-12-20', 'accepted', 1);
  await dispatch('2026-12-21T13:00:00Z');
  outcome('juniper', '2026-12-21', 'accepted', 1);
  seedZone('juniper', owner, 'America/New_York', 3);
  await dispatch('2027-03-13T12:00:00Z');
  await dispatch('2027-03-14T11:00:00Z', '2027-03-14T10:45:00Z');
  outcome('juniper', '2027-03-13', 'accepted', 1);
  outcome('juniper', '2027-03-14', 'accepted', 1);
  assert.equal(
    receipt('juniper', '2027-03-14').checked_at - receipt('juniper', '2027-03-13').checked_at,
    23 * 3_600_000,
    '7 am follows DST',
  );

  // The provider cannot be called after the real-time cutoff passes during authorization.
  beforeAuthorize = () => {
    now = timestamp('2027-03-15T12:30:00Z');
  };
  const callsBeforeCutoff = requests.length;
  await dispatch('2027-03-15T12:29:59Z', '2027-03-15T12:15:00Z');
  assert.equal(requests.length, callsBeforeCutoff);
  assert.equal(outcome('juniper', '2027-03-15', 'skipped', 1).reason, 'authorization_expired');

  // A stalled handoff can lose its lease. A later tick wins the claim and the old
  // result cannot replace the accepted receipt, even though both share the same key.
  let resolveFirst;
  let began;
  const entered = new Promise((resolve) => {
    began = resolve;
  });
  provider = () =>
    new Promise((resolve) => {
      resolveFirst = resolve;
      began();
    });
  const stale = dispatch('2027-03-16T11:00:00Z');
  await entered;
  provider = null;
  await dispatch('2027-03-16T11:15:00Z');
  const recovered = outcome('juniper', '2027-03-16', 'accepted', 2);
  resolveFirst(Response.json({ id: 'stale-claim-must-not-win' }));
  await stale;
  assert.equal(receipt('juniper', '2027-03-16').message_id, recovered.message_id);
  assert.equal(requests.at(-1).key, requests.at(-2).key);
  assert.equal(requests.at(-1).body, requests.at(-2).body);

  provider = () => Promise.reject(new Error('acceptance unknown'));
  await dispatch('2027-03-17T11:00:00Z');
  env.STOCK_SUMMARY_RESEND_API_KEY = 're_fictional_changed';
  await dispatch('2027-03-17T11:15:00Z');
  assert.equal(outcome('juniper', '2027-03-17', 'held', 1).reason, 'sending_config_changed');
  env.STOCK_SUMMARY_RESEND_API_KEY = 're_fictional';

  // Replacing the owner invalidates the old consent even if the new account is verified.
  sql.prepare("INSERT INTO memberships VALUES(?,'juniper','owner')").run(other);
  sql
    .prepare("UPDATE memberships SET role='manager' WHERE company_id='juniper' AND user_id=?")
    .run(owner);
  useOwner('juniper', 'owner', other);
  globalThis.summaryFixture.user.email = email('birch');
  assert.equal((await ok(get())).needsConfirmation, true);
  await dispatch('2027-03-18T11:00:00Z');
  assert.equal(receipt('juniper', '2027-03-18'), undefined);

  const audits = sql
    .prepare("SELECT action,target FROM security_audit WHERE company_id='juniper'")
    .all();
  for (const action of [
    'stock_summary.enabled',
    'stock_summary.disabled',
    'stock_summary.invalidated',
    'company_time_zone.changed',
  ])
    assert.ok(audits.some((row) => row.action === action));
  assert.doesNotMatch(
    JSON.stringify(audits) + JSON.stringify(logs),
    /@example\.test|re_fictional|redacted fake|Whole milk/,
  );
  assert.ok(logs.every((line) => JSON.parse(line).event !== 'stock_summary.tick_failed'));
} finally {
  Date.now = realNow;
  globalThis.fetch = realFetch;
  console.log = realLog;
  sql.close();
}
console.log(
  'PASS: scheduled stock summary dispatch, D1 consent/claim/receipt lifecycle, tenant rendering, password, windows, retries, holds and opt-out.',
);
