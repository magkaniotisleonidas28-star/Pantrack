import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Café account step S2a (decision 0013): devices. A device keeps its own token (hashed in
// the database), is Staff level, reaches one café only, and ends when disconnected, after
// 30 days unused, when the password changes, or when its account leaves the café.
const out = '.sites-runtime/cafe-devices';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * as devices from '../../src/lib/cafe-devices';
export { createSession, hash } from '../../src/lib/auth';
export { captureAuthenticationFence } from '../../src/lib/auth-session-fence';
export { getChatGPTUser } from '../../src/lib/chatgpt-auth';
export { companyAccess } from '../../src/lib/company-access';
export * as route from '../../src/app/api/devices/route';
export * as companies from '../../src/app/api/companies/route';
export * as workspace from '../../src/app/api/workspace/route';
export { POST as authPOST } from '../../src/app/api/auth/route';`,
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
      name: 'devices',
      setup(b) {
        b.onResolve(
          { filter: /^cloudflare:workers$|^next\/headers$|^next\/navigation$|^@\/db\/raw$/ },
          (a) => ({ path: a.path, namespace: 'devices' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'devices' }, (a) => ({
          contents:
            a.path === 'next/headers'
              ? 'export async function headers(){return globalThis.devicesHeaders}'
              : a.path === 'next/navigation'
                ? 'export function redirect(path){throw new Error(path)}'
                : a.path === 'cloudflare:workers'
                  ? 'export const env=globalThis.devicesEnv'
                  : 'export function database(){return globalThis.devicesDb}',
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
let failDb = false;
globalThis.devicesDb = {
  prepare: (query) => {
    if (failDb) throw new Error('Fictional D1 outage');
    return new Statement(sql, query);
  },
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
globalThis.devicesEnv = {
  APP_ORIGIN: 'https://app.local',
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'public-test',
  AUTH_ENCRYPTION_KEY: 'ab'.repeat(32),
};
// The sign-in provider, faked: an access token names one verified account.
const accounts = {
  cafe: crypto.randomUUID(),
  manager: crypto.randomUUID(),
  other: crypto.randomUUID(),
};
globalThis.fetch = async (url, init = {}) => {
  assert.ok(String(url).startsWith('https://test.supabase.co/auth/v1/'));
  const name = init.headers?.Authorization?.slice(7);
  if (!accounts[name]) return Response.json({ error: 'expired' }, { status: 401 });
  return Response.json({
    id: accounts[name],
    email: name + '@example.test',
    email_confirmed_at: '2026-01-01T00:00:00Z',
  });
};
const m = await import(`../${out}/bundle.mjs`);
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');

async function passwordSession(name) {
  const fresh = await m.createSession(
    { access_token: name, expires_in: 3600 },
    await m.captureAuthenticationFence(),
  );
  return `__Host-pantrack=${fresh.token}`;
}
for (const [name, company, role] of [
  ['cafe', 'a', 'owner'],
  ['cafe', 'b', 'owner'],
  ['manager', 'a', 'manager'],
]) {
  if (!sql.prepare('SELECT 1 FROM auth_users WHERE id=?').get(accounts[name]))
    await passwordSession(name);
  sql
    .prepare('INSERT INTO memberships(user_id,company_id,role) VALUES(?,?,?)')
    .run(accounts[name], company, role);
}

const request = (path, method, body, cookie) =>
  new Request(`https://app.local/api/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://app.local',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
async function call(handler, path, method, body, cookie) {
  globalThis.devicesHeaders = new Headers(cookie ? { Cookie: cookie } : {});
  const response = await handler(
    request(
      path + (method === 'GET' ? `?companyId=${body.companyId}` : ''),
      method,
      method === 'GET' ? null : body,
      cookie,
    ),
  );
  return {
    status: response.status,
    body: await response.json(),
    cookies: response.headers.getSetCookie(),
  };
}
const register = (cookie, extra = {}) =>
  call(
    m.route.POST,
    'devices',
    'POST',
    { action: 'register', companyId: 'a', kind: 'tablet', name: 'Counter tablet', ...extra },
    cookie,
  );
const cookieFrom = (result) => {
  const set = result.cookies.find((c) => c.startsWith('__Host-pantrack-device='));
  return set.split(';')[0];
};
const user = async (cookie) => {
  globalThis.devicesHeaders = new Headers({ Cookie: cookie });
  return m.getChatGPTUser();
};
const devices = () => sql.prepare('SELECT * FROM cafe_devices ORDER BY created_at').all();

// --- Setting up a device turns a fresh password sign-in into the device's own sign-in.
const ownerPassword = await passwordSession('cafe');
const passwordToken = ownerPassword.split('=')[1];
const set = await register(ownerPassword);
assert.equal(set.status, 200, JSON.stringify(set.body));
assert.ok(
  set.cookies.some((c) => c.startsWith('__Host-pantrack=;') && /Max-Age=0/.test(c)),
  'Password cookie cleared',
);
const tablet = cookieFrom(set);
assert.match(tablet, /^__Host-pantrack-device=[a-f0-9]{64}$/);
assert.ok(
  set.cookies.some((c) => /__Host-pantrack-device=.*HttpOnly.*SameSite=Lax.*Secure/.test(c)),
);
const tabletToken = tablet.split('=')[1];
assert.equal(
  sql.prepare('SELECT count(*) n FROM auth_sessions WHERE hash=?').get(await m.hash(passwordToken))
    .n,
  0,
  'The password sign-in ended in the same write',
);
const [row] = devices();
assert.equal(row.token_hash, await m.hash(tabletToken));
assert.equal(row.kind, 'tablet');
assert.equal(row.user_id, accounts.cafe);
// The token itself is in no table.
for (const { name } of sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
  for (const r of sql.prepare(`SELECT * FROM "${name}"`).all())
    assert.ok(!JSON.stringify(r).includes(tabletToken), `token stored readable in ${name}`);
assert.ok(
  sql
    .prepare("SELECT 1 FROM security_audit WHERE action='device.registered' AND target=?")
    .get(row.id),
);
// The old password cookie no longer signs anyone in.
assert.equal(await user(ownerPassword), null);

// --- The device is Staff, for café a only.
const session = await user(tablet);
assert.deepEqual(
  {
    level: session.level,
    company: session.deviceCompanyId,
    kind: session.deviceKind,
    user: session.userId,
  },
  { level: 'staff', company: 'a', kind: 'tablet', user: accounts.cafe },
);
assert.equal((await m.companyAccess(session, 'a')).role, 'employee');
assert.equal(
  await m.companyAccess(session, 'b'),
  null,
  'The café account also owns b, but this device is for a',
);
let list = await call(m.companies.GET, 'companies', 'GET', { companyId: '' }, tablet);
assert.deepEqual(
  list.body.companies.map((c) => [c.id, c.role]),
  [['a', 'employee']],
);
assert.equal(
  (await call(m.workspace.GET, 'workspace', 'GET', { companyId: 'b' }, tablet)).status,
  403,
);
assert.equal(
  (await call(m.workspace.GET, 'workspace', 'GET', { companyId: 'a' }, tablet)).status,
  200,
);
// Staff can't list, set up or disconnect devices.
assert.equal((await call(m.route.GET, 'devices', 'GET', { companyId: 'a' }, tablet)).status, 403);
assert.equal((await register(tablet)).status, 403);
assert.equal(
  (
    await call(
      m.route.POST,
      'devices',
      'POST',
      { action: 'disconnect', companyId: 'a', id: row.id },
      tablet,
    )
  ).status,
  403,
);
// A wrong or malformed device token signs nobody in.
assert.equal(await user('__Host-pantrack-device=' + 'f'.repeat(64)), null);
assert.equal(await user('__Host-pantrack-device=nope'), null);

// --- Who can set one up: a fresh password sign-in on the café's owner account.
assert.equal((await register(null)).status, 401);
const managerPassword = await passwordSession('manager');
assert.equal((await register(managerPassword)).status, 403, 'A manager account cannot');
const stale = await passwordSession('cafe');
sql
  .prepare('UPDATE auth_sessions SET reauthenticated_at=? WHERE hash=?')
  .run(Date.now() - 6 * 60_000, await m.hash(stale.split('=')[1]));
const staleResult = await register(stale);
assert.equal(staleResult.status, 403);
assert.match(staleResult.body.error, /password again/);
assert.equal((await register(await passwordSession('cafe'), { kind: 'phone' })).status, 400);
assert.equal((await register(await passwordSession('cafe'), { name: '' })).status, 400);
// Two set-ups from one password sign-in at once: only one device is made.
const once = await passwordSession('cafe');
const pair = await Promise.all([register(once, { name: 'One' }), register(once, { name: 'Two' })]);
assert.deepEqual(pair.map((r) => r.status).sort(), [200, 403]);
assert.equal(devices().filter((d) => ['One', 'Two'].includes(d.name)).length, 1);

// --- The owner lists and disconnects devices; a device can sign itself out.
const ownerNow = await passwordSession('cafe');
list = await call(m.route.GET, 'devices', 'GET', { companyId: 'a' }, ownerNow);
assert.equal(list.status, 200);
assert.deepEqual(
  list.body.devices.map((d) => d.name),
  ['Counter tablet', devices()[1].name],
);
assert.ok(['One', 'Two'].includes(devices()[1].name));
assert.ok(list.body.devices.every((d) => !('tokenHash' in d) && !('token_hash' in d)));
const second = devices()[1];
let result = await call(
  m.route.POST,
  'devices',
  'POST',
  { action: 'disconnect', companyId: 'a', id: second.id },
  ownerNow,
);
assert.equal(result.status, 200);
assert.equal(
  (
    await call(
      m.route.POST,
      'devices',
      'POST',
      { action: 'disconnect', companyId: 'a', id: second.id },
      ownerNow,
    )
  ).status,
  404,
);
assert.equal(
  (
    await call(
      m.route.POST,
      'devices',
      'POST',
      { action: 'disconnect', companyId: 'b', id: row.id },
      ownerNow,
    )
  ).status,
  404,
  "Café b's owner can't reach café a's device through b",
);
const phone = cookieFrom(
  await register(await passwordSession('cafe'), { kind: 'personal', name: "Owner's phone" }),
);
assert.equal((await user(phone)).deviceKind, 'personal');
result = await call(m.route.POST, 'devices', 'POST', { action: 'leave', companyId: 'a' }, phone);
assert.equal(result.status, 200);
assert.ok(
  result.cookies.some((c) => c.startsWith('__Host-pantrack-device=;') && /Max-Age=0/.test(c)),
);
assert.equal(await user(phone), null, 'Signed itself out');
assert.equal(
  (
    await call(
      m.route.POST,
      'devices',
      'POST',
      { action: 'leave', companyId: 'a' },
      await passwordSession('cafe'),
    )
  ).status,
  400,
);

// --- Signing out with the normal button also ends a device.
const laptop = cookieFrom(
  await register(await passwordSession('cafe'), { kind: 'personal', name: 'Laptop' }),
);
result = await call(m.authPOST, 'auth', 'POST', { action: 'signout' }, laptop);
assert.equal(result.status, 200);
assert.ok(result.cookies.some((c) => c.startsWith('__Host-pantrack-device=;')));
assert.equal(await user(laptop), null);

// --- Long disuse: used recently keeps it; 30 days unused ends it.
const day = 24 * 60 * 60_000;
sql.prepare('UPDATE cafe_devices SET last_seen_at=? WHERE id=?').run(Date.now() - 29 * day, row.id);
assert.ok(await user(tablet), 'Used within 30 days');
assert.ok(
  sql.prepare('SELECT last_seen_at FROM cafe_devices WHERE id=?').get(row.id).last_seen_at >
    Date.now() - 60_000,
  'Use is recorded',
);
const seen = sql
  .prepare('SELECT last_seen_at FROM cafe_devices WHERE id=?')
  .get(row.id).last_seen_at;
await user(tablet);
assert.equal(
  sql.prepare('SELECT last_seen_at FROM cafe_devices WHERE id=?').get(row.id).last_seen_at,
  seen,
  'Written at most every few minutes',
);
sql.prepare('UPDATE cafe_devices SET last_seen_at=? WHERE id=?').run(Date.now() - 31 * day, row.id);
assert.equal(await user(tablet), null, 'Unused for 31 days');
sql.prepare('UPDATE cafe_devices SET last_seen_at=? WHERE id=?').run(Date.now(), row.id);
assert.ok(await user(tablet));

// --- The account leaving the café, or a password change, ends the device.
// Only reachable after an ownership transfer; the fixture removes the membership directly.
const lastOwner = sql
  .prepare("SELECT sql FROM sqlite_master WHERE name='membership_last_owner_delete'")
  .get().sql;
sql.exec('DROP TRIGGER membership_last_owner_delete');
sql.prepare("DELETE FROM memberships WHERE user_id=? AND company_id='a'").run(accounts.cafe);
assert.equal(await user(tablet), null, 'Account no longer in the café');
sql
  .prepare("INSERT INTO memberships(user_id,company_id,role) VALUES(?,'a','owner')")
  .run(accounts.cafe);
sql.exec(lastOwner);
assert.ok(await user(tablet));
sql
  .prepare('UPDATE auth_users SET recovery_id=?,recovery_until=? WHERE id=?')
  .run('r1', Date.now() + 30_000, accounts.cafe);
assert.equal(await user(tablet), null, 'During a password reset');
// As a finished password reset does: the account moves to the next sign-in epoch.
sql.exec('UPDATE auth_fence SET epoch=epoch+1 WHERE id=1');
sql
  .prepare(
    'UPDATE auth_users SET recovery_id=NULL,recovery_until=0,session_epoch=(SELECT epoch FROM auth_fence WHERE id=1) WHERE id=?',
  )
  .run(accounts.cafe);
assert.equal(await user(tablet), null, 'After a password change');

// --- At most 20 signed-in devices per café. Devices ended by the password change don't count.
const live = () =>
  sql
    .prepare(
      "SELECT count(*) n FROM cafe_devices d WHERE company_id='a' AND disconnected_at IS NULL AND epoch=(SELECT session_epoch FROM auth_users WHERE id=d.user_id)",
    )
    .get().n;
assert.equal(live(), 0, 'Every earlier device ended with the password change');
for (let i = 0; i < 20; i++)
  assert.equal(
    (await register(await passwordSession('cafe'), { name: 'Tablet ' + i })).status,
    200,
    'device ' + i,
  );
const full = await register(await passwordSession('cafe'), { name: 'One too many' });
assert.equal(full.status, 409);
assert.match(full.body.error, /20 devices/);
assert.equal(live(), 20);
list = await call(m.route.GET, 'devices', 'GET', { companyId: 'a' }, await passwordSession('cafe'));
assert.equal(list.body.devices.length, 20, 'Ended devices are not listed');

// --- No cookie at all is simply signed out, even where the site address isn't set.
const origin = globalThis.devicesEnv.APP_ORIGIN;
delete globalThis.devicesEnv.APP_ORIGIN;
globalThis.devicesHeaders = new Headers();
assert.equal(await m.getChatGPTUser(), null);
globalThis.devicesEnv.APP_ORIGIN = origin;

// --- A database outage is reported as one, not as signed out.
failDb = true;
await assert.rejects(user(tablet), /temporarily unavailable/);
failDb = false;
console.log(
  'PASS: café devices: own hashed token, Staff level, one café, disconnect, 30 days, password change.',
);
