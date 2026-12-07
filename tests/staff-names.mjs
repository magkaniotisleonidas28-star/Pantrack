import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Café account step S4b (decision 0013): staff names. Managers and the owner keep the list;
// the owner switches names off; every waste entry, run-out report and delivery count keeps the
// device, the level and any tapped name, recorded once by the shared route gate.
const out = '.sites-runtime/staff-names';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * as route from '../../src/app/api/staff-names/route';
export { withCompanyRoute } from '../../src/lib/authorization';`,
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
      name: 'names',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^cloudflare:workers$|^next\/headers$|^next\/navigation$|^@\/db\/raw$|^@\/lib\/chatgpt-auth$/,
          },
          (a) => ({ path: a.path, namespace: 'names' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'names' }, (a) => ({
          contents:
            a.path === 'next/headers'
              ? 'export async function headers(){return new Headers()}'
              : a.path === 'next/navigation'
                ? 'export function redirect(path){throw new Error(path)}'
                : a.path === 'cloudflare:workers'
                  ? 'export const env={APP_ORIGIN:"https://app.local"}'
                  : a.path === '@/db/raw'
                    ? 'export function database(){return globalThis.namesDb}'
                    : 'export const getChatGPTUser=async()=>globalThis.namesUser',
        }));
      },
    },
  ],
});
const m = await import(`../${out}/bundle.mjs`);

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
  async run() {
    const result = this.database.prepare(this.query).run(...this.values);
    return { success: true, results: [], meta: { changes: Number(result.changes) } };
  }
}
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const e of JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries)
  sql.exec(readFileSync(`drizzle/${e.tag}.sql`, 'utf8'));
globalThis.namesDb = { prepare: (query) => new Statement(sql, query) };
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');
for (const [user, company, role] of [
  ['u-cafe', 'a', 'owner'],
  ['u-cafe', 'b', 'owner'],
  ['u-maria', 'a', 'employee'],
])
  sql
    .prepare('INSERT INTO memberships(user_id,company_id,role) VALUES(?,?,?)')
    .run(user, company, role);
sql
  .prepare('INSERT INTO auth_users(id,email,verified_at) VALUES(?,?,?)')
  .run('u-cafe', 'cafe@example.test', 1);
sql
  .prepare(
    `INSERT INTO cafe_devices(id,company_id,user_id,kind,name,token_hash,epoch,created_at,last_seen_at)
      VALUES('dev-1','a','u-cafe','tablet','Counter tablet','h',0,1,1)`,
  )
  .run();

const tablet = { userId: 'u-cafe', level: 'staff', deviceId: 'dev-1', deviceCompanyId: 'a' };
const manager = { userId: 'u-cafe', level: 'manager' };
const owner = { userId: 'u-cafe', level: 'owner' };
const request = (path, method, body, headers = {}) =>
  new Request('https://app.local' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.local', ...headers },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
async function as(user, handler, path, method, body, headers) {
  globalThis.namesUser = user;
  const response = await handler(
    request(path + (method === 'GET' ? '?companyId=' + body.companyId : ''), method, body, headers),
  );
  return { status: response.status, body: await response.json() };
}
const list = (user, companyId = 'a') =>
  as(user, m.route.GET, '/api/staff-names', 'GET', { companyId });
const post = (user, body) =>
  as(user, m.route.POST, '/api/staff-names', 'POST', { companyId: 'a', ...body });

// --- The list: everyone reads it; managers and the owner edit it; names start on.
let r = await list(tablet);
assert.deepEqual(r.body, { enabled: true, names: [] }, 'Staff read the list, not who did what');
assert.equal((await post(tablet, { action: 'add', name: 'Maria' })).status, 403);
r = await post(manager, { action: 'add', name: '  Maria  ' });
assert.equal(r.status, 200);
const maria = r.body.id;
assert.equal(r.body.name, 'Maria');
assert.equal(
  (await post(manager, { action: 'add', name: 'maria' })).status,
  409,
  'Once per spelling',
);
assert.equal((await post(manager, { action: 'add', name: '   ' })).status, 400);
assert.equal((await post(manager, { action: 'add', name: 'x'.repeat(41) })).status, 400);
const sam = (await post(owner, { action: 'add', name: 'Sam' })).body.id;
const jo = (await post(owner, { action: 'add', name: 'Jo' })).body.id;
assert.deepEqual(
  (await list(tablet)).body.names.map((n) => n.name),
  ['Jo', 'Maria', 'Sam'],
);
assert.deepEqual((await list(owner, 'b')).body.names, [], 'Each café has its own list');
// Up to 50 listed names.
for (let i = 0; i < 47; i++)
  assert.equal((await post(owner, { action: 'add', name: 'Person ' + i })).status, 200);
r = await post(owner, { action: 'add', name: 'One too many' });
assert.equal(r.status, 409);
assert.match(r.body.error, /up to 50 names/);
// Removing: off the list; the name can be added again later.
assert.equal((await post(tablet, { action: 'remove', id: jo })).status, 403);
assert.equal((await post(manager, { action: 'remove', id: jo })).status, 200);
assert.equal((await post(manager, { action: 'remove', id: jo })).status, 404);
assert.ok(!(await list(tablet)).body.names.some((n) => n.name === 'Jo'));
assert.equal((await post(manager, { action: 'add', name: 'Person 99' })).status, 200);

// --- Names on or off: the owner only.
assert.equal((await post(manager, { action: 'setEnabled', enabled: false })).status, 403);
assert.equal((await post(tablet, { action: 'setEnabled', enabled: false })).status, 403);

// --- The shared gate records who made each entry, once.
const ok = async () => Response.json({ ok: true });
const refused = async () => Response.json({ error: 'No' }, { status: 409 });
const runOut = m.withCompanyRoute('run-out', ok);
const deliveries = m.withCompanyRoute('deliveries', ok);
const waste = m.withCompanyRoute('waste', ok);
const wasteRefused = m.withCompanyRoute('waste', refused);
const entry = async (user, handler, path, action, tapped, operationId = crypto.randomUUID()) => {
  globalThis.namesUser = user;
  const response = await handler(
    request(
      path,
      'POST',
      { companyId: 'a', action, operationId },
      tapped === undefined ? {} : { 'X-Pantrack-Staff-Name': tapped },
    ),
  );
  assert.ok([200, 409].includes(response.status));
  return {
    operationId,
    row: sql.prepare('SELECT * FROM cafe_entry_names WHERE operation_id=?').get(operationId),
  };
};
const named = (row) => [row.kind, row.staff_name, row.skipped, row.device_id, row.level];
let e = await entry(tablet, runOut, '/api/inventory/run-out', 'report', maria);
assert.deepEqual(named(e.row), ['run_out', 'Maria', 0, 'dev-1', 'staff']);
e = await entry(tablet, deliveries, '/api/po-cart-deliveries', 'count', 'skip');
assert.deepEqual(named(e.row), ['delivery_count', null, 1, 'dev-1', 'staff']);
e = await entry(tablet, waste, '/api/waste/entries', undefined, sam);
assert.deepEqual(named(e.row), ['waste', 'Sam', 0, 'dev-1', 'staff']);
e = await entry(manager, waste, '/api/waste', undefined, undefined);
assert.deepEqual(
  named(e.row),
  ['waste', null, 0, null, 'manager'],
  'No name sent: device and level',
);
e = await entry(tablet, runOut, '/api/inventory/run-out', 'report', jo);
assert.equal(e.row.staff_name, null, 'A removed name is not recorded');
e = await entry(tablet, runOut, '/api/inventory/run-out', 'report', crypto.randomUUID());
assert.deepEqual([e.row.staff_name, e.row.skipped], [null, 0], 'An unknown name is not recorded');
const otherCafe = (await post(owner, { companyId: 'b', action: 'add', name: 'Bea' })).body.id;
e = await entry(tablet, runOut, '/api/inventory/run-out', 'report', otherCafe);
assert.equal(e.row.staff_name, null, "Another café's name is not recorded");
// The employee's own account records the employee level.
e = await entry({ userId: 'u-maria', level: 'owner' }, waste, '/api/waste', undefined, maria);
assert.deepEqual(named(e.row), ['waste', 'Maria', 0, null, 'staff']);
// Only these entries, only when they succeed, and once.
assert.equal((await entry(tablet, wasteRefused, '/api/waste', undefined, maria)).row, undefined);
assert.equal(
  (await entry(manager, runOut, '/api/inventory/run-out', 'confirm', maria)).row,
  undefined,
);
assert.equal(
  (await entry(manager, deliveries, '/api/po-cart-deliveries', 'approve', maria)).row,
  undefined,
);
const once = crypto.randomUUID();
await entry(tablet, runOut, '/api/inventory/run-out', 'report', maria, once);
await entry(tablet, runOut, '/api/inventory/run-out', 'report', sam, once);
assert.equal(
  sql.prepare('SELECT staff_name FROM cafe_entry_names WHERE operation_id=?').get(once).staff_name,
  'Maria',
  'A repeated entry keeps its first record',
);
// A removed name stays on entries made before it was removed.
await post(manager, { action: 'remove', id: sam });
assert.ok(sql.prepare("SELECT 1 FROM cafe_entry_names WHERE staff_name='Sam'").get());

// --- With names off, tapped names are ignored.
assert.equal((await post(owner, { action: 'setEnabled', enabled: false })).status, 200);
assert.equal((await list(tablet)).body.enabled, false);
e = await entry(tablet, runOut, '/api/inventory/run-out', 'report', maria);
assert.deepEqual(named(e.row), ['run_out', null, 0, 'dev-1', 'staff']);
assert.equal((await post(owner, { action: 'setEnabled', enabled: true })).status, 200);

// --- Managers and the owner see who made recent entries.
r = await list(manager);
assert.ok(r.body.entries.length >= 10);
const latest = r.body.entries.find((x) => x.name === 'Maria' && x.kind === 'run_out');
assert.deepEqual(
  { device: latest.device, level: latest.level, skipped: latest.skipped },
  { device: 'Counter tablet', level: 'staff', skipped: false },
);
assert.ok(r.body.entries.some((x) => x.skipped));
assert.equal((await list(tablet)).body.entries, undefined, 'Staff do not');
assert.equal((await list(owner, 'b')).body.entries.length, 0, "Café b doesn't see café a's");
console.log('PASS: staff names: the list, the owner switch, and who made each entry, once.');
