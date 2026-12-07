import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { AsyncLocalStorage } from 'node:async_hooks';

// Café account step S2b (decision 0013): PINs. Only a keyed hash is stored; a PIN raises a
// device to Manager or Owner until the idle lock; wrong tries pause the device and, across
// the café, all PIN entry; tries sent at once can't get past either limit; and once a café
// has PINs a password sign-in acts at Staff there.
const out = '.sites-runtime/cafe-pins';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * as pins from '../../src/lib/cafe-pins';
export { createSession } from '../../src/lib/auth';
export { captureAuthenticationFence } from '../../src/lib/auth-session-fence';
export { getChatGPTUser } from '../../src/lib/chatgpt-auth';
export { companyAccess } from '../../src/lib/company-access';
export * as route from '../../src/app/api/devices/route';
export * as companies from '../../src/app/api/companies/route';`,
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
      name: 'pins',
      setup(b) {
        b.onResolve(
          { filter: /^cloudflare:workers$|^next\/headers$|^next\/navigation$|^@\/db\/raw$/ },
          (a) => ({ path: a.path, namespace: 'pins' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'pins' }, (a) => ({
          contents:
            a.path === 'next/headers'
              ? 'export async function headers(){return globalThis.pinsRequest.getStore()??globalThis.pinsHeaders}'
              : a.path === 'next/navigation'
                ? 'export function redirect(path){throw new Error(path)}'
                : a.path === 'cloudflare:workers'
                  ? 'export const env=globalThis.pinsEnv'
                  : 'export function database(){return globalThis.pinsDb}',
        }));
      },
    },
  ],
});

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
globalThis.pinsDb = {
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
globalThis.pinsEnv = {
  APP_ORIGIN: 'https://app.local',
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'public-test',
  AUTH_ENCRYPTION_KEY: 'ab'.repeat(32),
};
const accounts = { cafe: crypto.randomUUID() };
globalThis.fetch = async (url, init = {}) => {
  const name = init.headers?.Authorization?.slice(7);
  if (!accounts[name]) return Response.json({ error: 'expired' }, { status: 401 });
  return Response.json({
    id: accounts[name],
    email: name + '@example.test',
    email_confirmed_at: '2026-01-01T00:00:00Z',
  });
};
// Each request sees its own headers, as on Workers, even when requests overlap.
globalThis.pinsRequest = new AsyncLocalStorage();
const m = await import(`../${out}/bundle.mjs`);
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');
async function passwordSession() {
  const fresh = await m.createSession(
    { access_token: 'cafe', expires_in: 3600 },
    await m.captureAuthenticationFence(),
  );
  return `__Host-pantrack=${fresh.token}`;
}
await passwordSession();
for (const company of ['a', 'b'])
  sql
    .prepare("INSERT INTO memberships(user_id,company_id,role) VALUES(?,?,'owner')")
    .run(accounts.cafe, company);

async function call(method, body, cookie) {
  const requestHeaders = new Headers(cookie ? { Cookie: cookie } : {});
  const handler = method === 'GET' ? m.route.GET : m.route.POST;
  const url =
    'https://app.local/api/devices' + (method === 'GET' ? `?companyId=${body.companyId}` : '');
  const response = await globalThis.pinsRequest.run(requestHeaders, () =>
    handler(
      new Request(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://app.local',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      }),
    ),
  );
  return {
    status: response.status,
    body: await response.json(),
    cookies: response.headers.getSetCookie(),
  };
}
const post = (body, cookie) => call('POST', { companyId: 'a', ...body }, cookie);
async function newDevice(kind = 'tablet', company = 'a') {
  const r = await call(
    'POST',
    {
      action: 'register',
      companyId: company,
      kind,
      name: kind + ' ' + crypto.randomUUID().slice(0, 4),
    },
    await passwordSession(),
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookies.find((c) => c.startsWith('__Host-pantrack-device=')).split(';')[0];
}
const session = async (cookie) => {
  globalThis.pinsHeaders = new Headers({ Cookie: cookie });
  return m.getChatGPTUser();
};
const deviceId = async (cookie) => (await session(cookie)).deviceId;
const roleIn = async (cookie, company = 'a') =>
  (await m.companyAccess(await session(cookie), company))?.role ?? null;

// --- Which PINs are accepted.
const problem = m.pins.pinProblem;
for (const pin of ['4826', '73915', '50284713']) assert.equal(problem(pin, 'manager'), null, pin);
for (const pin of ['739104', '50284713']) assert.equal(problem(pin, 'owner'), null, pin);
for (const pin of ['482', '123456789', '48a6', '', ' 4826'])
  assert.match(problem(pin, 'manager'), /4 to 8 digits/, JSON.stringify(pin));
assert.match(problem('48261', 'owner'), /6 to 8 digits/);
for (const pin of ['0000', '1234', '4321', '7890', '0987', '1212', '1004', '2580'])
  assert.match(problem(pin, 'manager'), /too easy/, pin);
for (const pin of ['111111', '123456', '654321', '121212', '123123', '901234', '112233'])
  assert.match(problem(pin, 'owner'), /too easy/, pin);

// --- First-time PINs: the owner account with a fresh password, both PINs, once.
const MANAGER = '4826',
  OWNER = '739104';
const password = await passwordSession();
assert.equal(
  (await post({ action: 'setPins', managerPin: MANAGER, ownerPin: MANAGER }, password)).status,
  400,
);
let r = await post({ action: 'setPins', managerPin: '1234', ownerPin: OWNER }, password);
assert.equal(r.status, 400);
assert.match(r.body.error, /too easy/);
const tabletBeforePins = await newDevice();
r = await post({ action: 'unlock', pin: OWNER }, tabletBeforePins);
assert.equal(r.status, 409, 'No PINs yet');
assert.equal(
  (await post({ action: 'setPins', managerPin: MANAGER, ownerPin: OWNER }, tabletBeforePins))
    .status,
  403,
  'Not from a device',
);
const stale = await passwordSession();
sql.prepare('UPDATE auth_sessions SET reauthenticated_at=0').run();
assert.equal(
  (await post({ action: 'setPins', managerPin: MANAGER, ownerPin: OWNER }, stale)).status,
  403,
  'Password too old',
);
r = await post(
  { action: 'setPins', managerPin: MANAGER, ownerPin: OWNER },
  await passwordSession(),
);
assert.equal(r.status, 200, JSON.stringify(r.body));
r = await post(
  { action: 'setPins', managerPin: '5937', ownerPin: '840215' },
  await passwordSession(),
);
assert.deepEqual(
  [r.status, r.body.error],
  [409, 'This café already has PINs.'],
  'First-time setup only',
);
assert.deepEqual(
  sql
    .prepare("SELECT level FROM cafe_pins WHERE company_id='a' ORDER BY level")
    .all()
    .map((x) => x.level),
  ['manager', 'owner'],
);
// Neither PIN is stored or recorded readable anywhere.
for (const { name } of sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
  for (const row of sql.prepare(`SELECT * FROM "${name}"`).all())
    for (const value of Object.values(row))
      assert.ok(
        value !== MANAGER && value !== OWNER && value !== Number(MANAGER),
        `PIN in ${name}`,
      );
for (const row of sql.prepare('SELECT * FROM cafe_pins').all())
  assert.match(row.hash, /^[a-f0-9]{64}$/);
assert.ok(sql.prepare("SELECT 1 FROM security_audit WHERE action='pin.set'").get());

// --- A password sign-in acts at Staff in a café with PINs; café b (no PINs) is unchanged.
const ownerPassword = await passwordSession();
assert.equal(await roleIn(ownerPassword, 'a'), 'employee');
assert.equal(await roleIn(ownerPassword, 'b'), 'owner');
globalThis.pinsHeaders = new Headers({ Cookie: ownerPassword });
const list = await (await m.companies.GET(new Request('https://app.local/api/companies'))).json();
assert.deepEqual(
  list.companies.map((c) => [c.id, c.role]),
  [
    ['a', 'employee'],
    ['b', 'owner'],
  ],
);
assert.equal((await call('GET', { companyId: 'a' }, ownerPassword)).status, 403);
// Setting up a device still works there: owner account and a fresh password.
const tablet = await newDevice('tablet');
const phone = await newDevice('personal');

// --- A PIN raises one device; the Manager PIN to Manager, the Owner PIN to Owner.
assert.equal(await roleIn(tablet), 'employee');
r = await post({ action: 'unlock', pin: MANAGER }, tablet);
assert.deepEqual([r.status, r.body.level], [200, 'manager']);
assert.equal(await roleIn(tablet), 'manager');
assert.equal(await roleIn(phone), 'employee', 'Only the device the PIN was typed on');
r = await post({ action: 'unlock', pin: OWNER }, phone);
assert.deepEqual([r.status, r.body.level], [200, 'owner']);
assert.equal(await roleIn(phone), 'owner');
assert.equal(await roleIn(phone, 'b'), null, 'Still one café only');
assert.ok(sql.prepare("SELECT 1 FROM security_audit WHERE action='device.unlocked'").get());
r = await call('GET', { companyId: 'a' }, phone);
assert.equal(r.status, 200, 'Owner level lists devices');
assert.deepEqual(r.body.pins, { manager: true, owner: true });
assert.equal((await call('GET', { companyId: 'a' }, tablet)).status, 403, 'Manager level does not');
assert.equal(
  (await post({ action: 'unlock', pin: OWNER }, ownerPassword)).status,
  400,
  'PINs are for devices',
);

// --- The idle lock: 5 minutes on a tablet, 15 on own device; "in use" restarts it.
const setActive = async (cookie, minutesAgo) =>
  sql
    .prepare('UPDATE cafe_devices SET level_active_at=? WHERE id=?')
    .run(Date.now() - minutesAgo * 60_000, await deviceId(cookie));
await setActive(tablet, 4.5);
assert.equal(await roleIn(tablet), 'manager');
await setActive(tablet, 5.5);
assert.equal(await roleIn(tablet), 'employee', 'Tablet locked after 5 minutes');
assert.equal((await post({ action: 'active' }, tablet)).status, 200);
assert.equal(await roleIn(tablet), 'employee', '"In use" does not reopen a locked device');
await setActive(phone, 14.5);
assert.equal(await roleIn(phone), 'owner');
assert.equal((await post({ action: 'active' }, phone)).status, 200);
await setActive(phone, 14.5 - 14.5);
assert.equal(await roleIn(phone), 'owner', '"In use" restarts the clock');
await setActive(phone, 15.5);
assert.equal(await roleIn(phone), 'employee', 'Own device locked after 15 minutes');
// Plain reads don't keep it open: only the "in use" report and a PIN do.
await post({ action: 'unlock', pin: OWNER }, phone);
await setActive(phone, 10);
await call('GET', { companyId: 'a' }, phone);
assert.ok(
  sql.prepare('SELECT level_active_at FROM cafe_devices WHERE id=?').get(await deviceId(phone))
    .level_active_at <
    Date.now() - 9 * 60_000,
);
r = await post({ action: 'lock' }, phone);
assert.deepEqual([r.status, r.body.level], [200, 'staff']);
assert.equal(await roleIn(phone), 'employee', 'Lock button');

// --- Wrong PINs: five in a row pause the device, longer each time; a right PIN resets it.
const pausable = await newDevice();
const id = await deviceId(pausable);
for (let i = 1; i <= 4; i++) {
  r = await post({ action: 'unlock', pin: '5937' }, pausable);
  assert.deepEqual([r.status, r.body.triesLeft], [403, 5 - i]);
}
r = await post({ action: 'unlock', pin: '5937' }, pausable);
assert.equal(r.status, 429, 'Fifth wrong try pauses');
assert.ok(Math.abs(r.body.until - Date.now() - 60_000) < 5000, 'for 1 minute');
r = await post({ action: 'unlock', pin: MANAGER }, pausable);
assert.equal(r.status, 429, 'Even the right PIN waits');
assert.equal(
  sql.prepare('SELECT count(*) n FROM cafe_pin_attempts WHERE device_id=?').get(id).n,
  5,
  'Refused tries are not checked',
);
assert.ok(
  sql.prepare("SELECT 1 FROM security_audit WHERE action='pin.device_paused' AND target=?").get(id),
);
const endPause = () => sql.prepare('UPDATE cafe_devices SET pin_paused_until=0 WHERE id=?').run(id);
endPause();
for (let i = 0; i < 4; i++)
  assert.equal((await post({ action: 'unlock', pin: '5937' }, pausable)).status, 403);
r = await post({ action: 'unlock', pin: '5937' }, pausable);
assert.ok(Math.abs(r.body.until - Date.now() - 5 * 60_000) < 5000, 'Then 5 minutes');
endPause();
r = await post({ action: 'unlock', pin: MANAGER }, pausable);
assert.equal(r.status, 200, 'Right PIN after the pause');
assert.equal(
  sql.prepare('SELECT pin_pauses FROM cafe_devices WHERE id=?').get(id).pin_pauses,
  0,
  'and the pauses start over',
);
for (let i = 0; i < 4; i++) await post({ action: 'unlock', pin: '5937' }, pausable);
r = await post({ action: 'unlock', pin: '5937' }, pausable);
assert.ok(Math.abs(r.body.until - Date.now() - 60_000) < 5000, 'Back to 1 minute');
endPause();
for (let i = 0; i < 3; i++) await post({ action: 'unlock', pin: '5937' }, pausable);
assert.equal((await post({ action: 'unlock', pin: MANAGER }, pausable)).status, 200);
assert.equal(
  (await post({ action: 'unlock', pin: '5937' }, pausable)).body.triesLeft,
  4,
  'A right PIN starts the count again',
);

// --- Tries sent at once can't get past the device's limit.
// (The tries above already count toward the café's hour; start the café's count afresh.)
sql.prepare("DELETE FROM cafe_pin_attempts WHERE company_id='a'").run();
sql.prepare("UPDATE cafe_devices SET pin_streak_after=0 WHERE company_id='a'").run();
const rushed = await newDevice();
const rushedId = await deviceId(rushed);
const burst = await Promise.all(
  Array.from({ length: 12 }, () => post({ action: 'unlock', pin: '5937' }, rushed)),
);
assert.equal(
  burst.filter((x) => x.status === 403).length + burst.filter((x) => x.status === 429).length,
  12,
);
assert.equal(
  sql.prepare('SELECT count(*) n FROM cafe_pin_attempts WHERE device_id=?').get(rushedId).n,
  5,
  'Only five were checked',
);
assert.ok(burst.some((x) => x.status === 429));

// --- Across the café: 20 wrong tries an hour pause PIN entry on every device.
sql.prepare("DELETE FROM cafe_pin_attempts WHERE company_id='a'").run();
sql
  .prepare(
    "UPDATE cafe_devices SET pin_paused_until=0,pin_pauses=0,pin_streak_after=0 WHERE company_id='a'",
  )
  .run();
const crowd = [];
for (let i = 0; i < 5; i++) crowd.push(await newDevice());
const flood = await Promise.all(
  crowd.flatMap((c) => Array.from({ length: 5 }, () => post({ action: 'unlock', pin: '5937' }, c))),
);
assert.equal(flood.length, 25);
assert.equal(
  sql.prepare("SELECT count(*) n FROM cafe_pin_attempts WHERE company_id='a'").get().n,
  20,
  'Twenty checked at most',
);
const fresh = await newDevice();
r = await post({ action: 'unlock', pin: OWNER }, fresh);
assert.deepEqual(
  [r.status, r.body.cafe],
  [429, true],
  'A new device is paused too, even with the right PIN',
);
assert.ok(r.body.until > Date.now() + 50 * 60_000);
assert.equal(
  sql
    .prepare(
      "SELECT count(*) n FROM security_audit WHERE company_id='a' AND action='pin.cafe_paused'",
    )
    .get().n,
  1,
  'The owner is told once',
);
// Café b is not affected.
const other = await newDevice('tablet', 'b');
r = await post({ action: 'unlock', companyId: 'b', pin: OWNER }, other);
assert.equal(r.status, 409, "Café b has no PINs; café a's limits don't reach it");
// The hour passes.
sql.prepare("UPDATE cafe_pin_attempts SET at=at-? WHERE company_id='a'").run(61 * 60_000);
r = await post({ action: 'unlock', pin: OWNER }, fresh);
assert.deepEqual([r.status, r.body.level], [200, 'owner']);

// --- What the screens are told: the owner sees the pauses by device; the café list
// carries this sign-in's device, level and lock time, and who may set things up.
r = await call('GET', { companyId: 'a' }, fresh);
assert.ok(
  r.body.pauses.some((p) => p.cafe),
  'The café-wide pause is listed',
);
assert.ok(
  r.body.pauses.some((p) => !p.cafe && p.device),
  'Device pauses name the device',
);
globalThis.pinsHeaders = new Headers({ Cookie: fresh });
let view = await (await m.companies.GET(new Request('https://app.local/api/companies'))).json();
assert.equal(view.session.device.level, 'owner');
assert.equal(view.session.device.kind, 'tablet');
assert.equal(view.session.device.idleMs, 5 * 60_000);
assert.ok(Math.abs(view.session.device.lockAt - (Date.now() + 5 * 60_000)) < 5000);
assert.deepEqual(
  view.companies.map((c) => [c.id, c.pins, c.canSetUp]),
  [['a', true, false]],
  'A device sets nothing up',
);
globalThis.pinsHeaders = new Headers({ Cookie: await passwordSession() });
view = await (await m.companies.GET(new Request('https://app.local/api/companies'))).json();
assert.equal(view.session.device, null);
assert.equal(view.session.freshPassword, true);
assert.deepEqual(
  view.companies.map((c) => [c.id, c.role, c.pins, c.canSetUp]),
  [
    ['a', 'employee', true, true],
    ['b', 'owner', false, true],
  ],
);

// --- Changing PINs: Owner level; the Owner PIN also needs the current one.
const NEW_MANAGER = '5937';
assert.equal((await post({ action: 'unlock', pin: MANAGER }, tablet)).status, 200);
assert.equal(
  (await post({ action: 'changePin', level: 'manager', pin: NEW_MANAGER }, tablet)).status,
  403,
  'Manager level cannot',
);
r = await post({ action: 'changePin', level: 'manager', pin: OWNER }, fresh);
assert.equal(r.status, 400, 'Must differ from the Owner PIN');
r = await post({ action: 'changePin', level: 'manager', pin: NEW_MANAGER }, fresh);
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(
  await roleIn(tablet),
  'employee',
  'Devices opened with the old Manager PIN go back to Staff',
);
assert.equal(
  (await post({ action: 'unlock', pin: MANAGER }, tablet)).status,
  403,
  'Old Manager PIN no longer works',
);
assert.equal((await post({ action: 'unlock', pin: NEW_MANAGER }, tablet)).body.level, 'manager');
const NEW_OWNER = '840215';
r = await post({ action: 'changePin', level: 'owner', pin: NEW_OWNER }, fresh);
assert.equal(r.status, 403, 'Needs the current Owner PIN');
r = await post(
  { action: 'changePin', level: 'owner', pin: NEW_OWNER, currentOwnerPin: NEW_MANAGER },
  fresh,
);
assert.deepEqual(
  [r.status, r.body.status],
  [403, 'wrong'],
  'The Manager PIN is not the Owner PIN, and the try counts',
);
r = await post(
  { action: 'changePin', level: 'owner', pin: NEW_OWNER, currentOwnerPin: OWNER },
  fresh,
);
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(
  await roleIn(fresh),
  'employee',
  'Owner devices go back to Staff after the Owner PIN changes',
);
assert.equal((await post({ action: 'unlock', pin: OWNER }, fresh)).status, 403);
assert.equal((await post({ action: 'unlock', pin: NEW_OWNER }, fresh)).body.level, 'owner');
assert.equal(
  sql.prepare("SELECT count(*) n FROM security_audit WHERE action='pin.changed'").get().n,
  2,
);

// --- The key matters: with a different server secret, stored PINs no longer match.
globalThis.pinsEnv.AUTH_ENCRYPTION_KEY = 'cd'.repeat(32);
assert.equal((await post({ action: 'unlock', pin: NEW_OWNER }, fresh)).status, 403);
globalThis.pinsEnv.AUTH_ENCRYPTION_KEY = 'ab'.repeat(32);
assert.equal((await post({ action: 'unlock', pin: NEW_OWNER }, fresh)).status, 200);

// --- A password change still ends every device, unlocked ones included.
sql.exec('UPDATE auth_fence SET epoch=epoch+1 WHERE id=1');
sql
  .prepare(
    'UPDATE auth_users SET session_epoch=(SELECT epoch FROM auth_fence WHERE id=1) WHERE id=?',
  )
  .run(accounts.cafe);
for (const cookie of [tablet, phone, fresh]) assert.equal(await session(cookie), null);
console.log(
  'PASS: café PINs: keyed hashes, levels by PIN, idle lock, wrong-try pauses that hold at once and across devices.',
);
