import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { AsyncLocalStorage } from 'node:async_hooks';

// Café account step S3b (decision 0013): a forgotten Owner PIN is reset only through the
// café's email. Was PINs: Only a keyed hash is stored; a PIN raises a
// device to Manager or Owner until the idle lock; wrong tries pause the device and, across
// the café, all PIN entry; tries sent at once can't get past either limit; and once a café
// has PINs a password sign-in acts at Staff there.
const out = '.sites-runtime/cafe-pin-reset';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * as pins from '../../src/lib/cafe-pins';
export { createSession } from '../../src/lib/auth';
export { captureAuthenticationFence } from '../../src/lib/auth-session-fence';
export { getChatGPTUser } from '../../src/lib/chatgpt-auth';
export { companyAccess } from '../../src/lib/company-access';
export * as route from '../../src/app/api/devices/route';
export * as companies from '../../src/app/api/companies/route';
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
const accounts = { cafe: crypto.randomUUID(), manager: crypto.randomUUID() };
// The fake provider: emails sent (by address) and one-time links (token hash -> account).
const sent = [];
const links = new Map();
globalThis.fetch = async (url, init = {}) => {
  const path = new URL(url).pathname,
    body = init.body ? JSON.parse(init.body) : {};
  if (path.endsWith('/otp')) {
    sent.push(body);
    return Response.json({});
  }
  if (path.endsWith('/verify')) {
    const name = links.get(body.token_hash);
    if (!name || body.type !== 'email') return Response.json({ error: 'expired' }, { status: 403 });
    links.delete(body.token_hash);
    return Response.json({ access_token: name, expires_in: 3600 });
  }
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
async function passwordSession(name = 'cafe') {
  const fresh = await m.createSession(
    { access_token: name, expires_in: 3600 },
    await m.captureAuthenticationFence(),
  );
  return `__Host-pantrack=${fresh.token}`;
}
await passwordSession();
await passwordSession('manager');
for (const company of ['a', 'b'])
  sql
    .prepare("INSERT INTO memberships(user_id,company_id,role) VALUES(?,?,'owner')")
    .run(accounts.cafe, company);
sql
  .prepare("INSERT INTO memberships(user_id,company_id,role) VALUES(?,'a','manager')")
  .run(accounts.manager);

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

// Opening an emailed link, as the /auth/callback page does: a sign-in cookie comes back.
async function openLink(tokenHash) {
  const response = await globalThis.pinsRequest.run(new Headers(), () =>
    m.authPOST(
      new Request('https://app.local/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://app.local' },
        body: JSON.stringify({ action: 'verify', token_hash: tokenHash, type: 'pin' }),
      }),
    ),
  );
  const body = await response.json();
  const cookie = response.headers.getSetCookie().find((c) => c.startsWith('__Host-pantrack='));
  return { status: response.status, body, cookie: cookie?.split(';')[0] };
}
const companiesView = (cookie) =>
  globalThis.pinsRequest.run(new Headers({ Cookie: cookie }), async () =>
    (await m.companies.GET(new Request('https://app.local/api/companies'))).json(),
  );
const unlock = (pin, cookie) => post({ action: 'unlock', pin }, cookie);
const reset = (pin, cookie) => post({ action: 'resetOwnerPin', pin }, cookie);
const MANAGER = '4826',
  OWNER = '739104',
  NEW_OWNER = '840215';

// --- Asking needs the café to have an Owner PIN.
const tablet = await newDevice();
let r = await post({ action: 'requestOwnerPinReset' }, tablet);
assert.equal(r.status, 409);
assert.equal(sent.length, 0);
assert.equal(
  (await post({ action: 'setPins', managerPin: MANAGER, ownerPin: OWNER }, await passwordSession()))
    .status,
  200,
);
const owner = await newDevice('personal');
assert.equal((await unlock(OWNER, owner)).body.level, 'owner');

// --- Anyone at the café may ask; the email goes only to the café's owner account.
r = await post({ action: 'requestOwnerPinReset' }, tablet);
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual(r.body.sentTo, ['c•••@example.test']);
assert.deepEqual(sent, [{ email: 'cafe@example.test', create_user: false }]);
assert.ok(sql.prepare("SELECT 1 FROM security_audit WHERE action='pin.reset_requested'").get());
// At most 3 an hour for the café, even when asked at once.
const burst = await Promise.all(
  Array.from({ length: 5 }, () => post({ action: 'requestOwnerPinReset' }, tablet)),
);
assert.equal(burst.filter((x) => x.status === 200).length, 2, 'Two more, then the limit');
assert.equal(burst.filter((x) => x.status === 429).length, 3);
assert.equal(sent.length, 3);
sql
  .prepare("UPDATE security_audit SET created=created-? WHERE action='pin.reset_requested'")
  .run(61 * 60_000);

// --- Only the sign-in made by the link can reset, once, within 15 minutes.
const passwordOnly = await passwordSession();
r = await reset(NEW_OWNER, passwordOnly);
assert.equal(r.status, 403, 'The password alone cannot reset the Owner PIN');
assert.equal((await reset(NEW_OWNER, tablet)).status, 403, 'Nor a device');
links.set('link-1', 'cafe');
const opened = await openLink('link-1');
assert.equal(opened.status, 200, JSON.stringify(opened.body));
assert.equal(opened.body.pinReset, true);
const view = await companiesView(opened.cookie);
assert.ok(Math.abs(view.session.pinResetUntil - (Date.now() + 15 * 60_000)) < 5000);
assert.equal((await companiesView(passwordOnly)).session.pinResetUntil, null);
assert.equal((await openLink('link-1')).status, 400, 'A link works once');
// A wrong new PIN doesn't use the reset up.
r = await reset(MANAGER, opened.cookie);
assert.equal(r.status, 400, 'Must differ from the Manager PIN');
r = await reset('123456', opened.cookie);
assert.equal(r.status, 400);
// Two at once: one wins.
const both = await Promise.all([reset(NEW_OWNER, opened.cookie), reset('840216', opened.cookie)]);
assert.deepEqual(both.map((x) => x.status).sort(), [200, 403]);
const chosen = both[0].status === 200 ? NEW_OWNER : '840216';
assert.equal((await reset('840217', opened.cookie)).status, 403, 'Used up');
assert.equal((await companiesView(opened.cookie)).session.pinResetUntil, null);
assert.equal(
  sql.prepare("SELECT count(*) n FROM security_audit WHERE action='pin.reset'").get().n,
  1,
);
// The old Owner PIN no longer works; the new one does; devices open as Owner went back.
assert.equal(await roleIn(owner), 'employee', 'Devices open as Owner are back to Staff');
assert.equal((await unlock(OWNER, owner)).status, 403);
assert.equal((await unlock(chosen, owner)).body.level, 'owner');
// The Manager PIN is unchanged.
assert.equal((await unlock(MANAGER, tablet)).body.level, 'manager');

// --- A link that is too old, or opened on a manager's own account, can't reset.
links.set('link-2', 'cafe');
const late = await openLink('link-2');
sql.prepare('UPDATE cafe_pin_resets SET expires_at=? WHERE used_at IS NULL').run(Date.now() - 1);
r = await reset('840218', late.cookie);
assert.equal(r.status, 403);
assert.match(r.body.error, /run out or was already used/);
links.set('link-3', 'manager');
const managerLink = await openLink('link-3');
assert.equal(managerLink.status, 200);
assert.equal((await reset('840219', managerLink.cookie)).status, 403, 'Only the owner account');
assert.equal((await unlock(chosen, owner)).body.level, 'owner', 'Owner PIN unchanged');

// --- No PIN is stored or recorded readable.
for (const { name } of sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
  for (const row of sql.prepare(`SELECT * FROM "${name}"`).all())
    for (const value of Object.values(row))
      assert.ok(![MANAGER, OWNER, chosen].includes(String(value)), `PIN in ${name}`);
console.log(
  'PASS: Owner PIN reset by email: owner inbox only, one link sign-in, once, 15 minutes.',
);
