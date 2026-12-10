import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Café account step S1 (decision 0013): a session's level caps the role its account holds.
// The café account is always "owner" in memberships, so every server route is called here
// at Staff, Manager and Owner level, signed out and for another café.
const out = '.sites-runtime/session-levels';
mkdirSync(out, { recursive: true });

// --- Every API route is listed here. A new route fails this test until it is classified.
const SESSION_FREE = {
  auth: 'signs in and out; no café yet',
  'automation/tick': 'scheduler secret',
  'po-draft-schedules/tick': 'scheduler secret',
  'clover/webhook': 'Clover signature',
  'register/ingest': 'register token',
  'internal/po-cart-browser-session': 'internal worker secret',
  'internal/po-cart-worker': 'internal worker secret',
};
const OWN_CHECK = {
  members: 'companyAccess: owner-only lists and changes',
  'clover/callback': 'companyAccess: owner only',
  'clover/webhook/setup': 'companyAccess: owner only',
};
const FAMILY = {
  automation: 'automation',
  'cart-preview-context': 'purchasing',
  devices: 'devices',
  'staff-names': 'staff-names',
  'stock-summary': 'stock-summary',
  'clover/not-tracked': 'clover-not-tracked',
  clover: 'clover',
  companies: 'companies',
  'inventory/levels': 'inventory',
  inventory: 'inventory',
  'inventory/run-out': 'run-out',
  'inventory/count-review': 'count-review',
  'inventory/waste-totals': 'waste-totals',
  'inventory/menu-prices': 'menu-prices',
  'inventory/alerts': 'stock-alerts',
  'inventory/expiry': 'expiry-reminders',
  'inventory/usage': 'inventory',
  invoices: 'invoices',
  // R4e: the owner's switch for reading invoices and its spending (owner only).
  'invoices/reading': 'invoice-reading',
  payments: 'payments',
  'po-cart-authorizations': 'purchasing',
  'po-cart-confirmations': 'purchasing',
  'po-cart-deliveries': 'deliveries',
  'po-cart-jobs': 'purchasing',
  'po-cart-spending-limits': 'spending-limits',
  'po-draft-schedules': 'purchasing',
  'purchase-order-documents/check-prepared': 'purchasing',
  'purchase-order-documents/check': 'purchasing',
  'purchase-order-documents': 'purchasing',
  'purchase-order-exports': 'purchasing',
  'purchase-order-history-exports': 'purchasing',
  'purchase-orders': 'purchasing',
  'purchasing-suppliers': 'purchasing',
  register: 'register',
  'replenishment/proposals': 'replenishment',
  'replenishment/review': 'replenishment',
  'sales/events': 'sales',
  sales: 'sales',
  'waste/entries': 'waste',
  'waste/items': 'waste',
  'waste/review': 'waste-shortcuts',
  waste: 'waste',
  'waste/sales': 'waste',
  'waste/setup': 'waste-shortcuts',
  'waste/shortcuts': 'waste-shortcuts',
  'waste/suggestions/outcome': 'waste',
  'waste/suggestions': 'waste',
  'waste/suggestions/settings': 'waste-photo',
  workspace: 'workspace',
};
const routes = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) walk(path);
    else if (name === 'route.ts') routes.push(dir.slice('src/app/api/'.length));
  }
})('src/app/api');
assert.deepEqual(
  routes.slice().sort(),
  Object.keys({ ...SESSION_FREE, ...OWN_CHECK, ...FAMILY }).sort(),
  'Every API route is classified for levels',
);
const methods = {};
for (const route of routes) {
  const source = readFileSync(`src/app/api/${route}/route.ts`, 'utf8');
  methods[route] = [
    ...source.matchAll(/export (?:const|async function) (GET|POST|PUT|PATCH|DELETE)\b/g),
  ].map((m) => m[1]);
  if (FAMILY[route]) {
    const families = [...source.matchAll(/withCompanyRoute\(\s*'([a-z-]+)'/g)].map((x) => x[1]);
    assert.ok(families.length && families.every((f) => f === FAMILY[route]), `${route} family`);
    // Wrappers such as `const authorized = withCompanyRoute(...)` called by the export.
    const wrappers = [...source.matchAll(/const (\w+)\s*=\s*withCompanyRoute\(/g)].map((x) => x[1]);
    for (const method of methods[route]) {
      const direct = new RegExp(`export const ${method}\\s*=\\s*withCompanyRoute\\(`).test(source);
      // The exported function's body, or that of the function it re-exports.
      const alias = source.match(new RegExp(`export const ${method}\\s*=\\s*(\\w+);`))?.[1];
      const fn = alias ? `function ${alias}\\b` : `export async function ${method}\\b`;
      const body =
        source.split(new RegExp(fn))[1]?.split(/\n(export |async function |function )/)[0] ?? '';
      assert.ok(
        direct || wrappers.some((name) => body.includes(name + '(')),
        `${route} ${method} goes through the shared gate as ${FAMILY[route]}`,
      );
    }
  }
  if (OWN_CHECK[route]) assert.match(source, /companyAccess\(\s*(u|user),/, route);
}

// --- Code that reads memberships itself. Each is reached only through the routes above, and
// needs no more than their gate allows; the owner-only ones also check the session level.
const MEMBERSHIP_READERS = {
  'src/lib/company-access.ts': 'the shared check; caps by level',
  'src/lib/cafe-devices.ts':
    'a device needs its account still in its café; set up on the owner account',
  'src/lib/cafe-pin-reset.ts':
    'finds the café owner account’s email for a PIN reset link; decides no access',
  'src/lib/memberships.ts': 'members route; owner by companyAccess first',
  'src/app/api/members/route.ts': 'lists members after the owner check',
  'src/app/api/companies/route.ts': 'café list; roles capped by level',
  'src/app/api/stock-summary/route.ts':
    'confirmed shared zone save after Owner level and membership checks',
  'src/lib/d1-stock-summary-settings.ts':
    'settings require Owner level; scheduled reads resolve consent and verified recipient',
  'src/lib/d1-po-cart-spending-limits.ts': 'owner + Owner level (spending)',
  'src/lib/d1-po-cart-confirmations.ts': 'owner review needs Owner level; else owner/manager',
  'src/lib/d1-po-cart-authorizations.ts': 'amounts need Owner level; else owner/manager',
  'src/lib/d1-po-cart-browser-sessions.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-po-cart-deliveries.ts':
    'employee+ to count, owner/manager to approve; deliveries gate matches',
  'src/lib/d1-po-cart-jobs.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-po-cart-preparation.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-po-cart-reconciliation.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-po-draft-schedules.ts': 'owner/manager; lists approvers by membership',
  'src/lib/d1-purchase-order-drafts.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-purchase-order-exports.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-purchase-order-history.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-purchase-order-history-exports.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-purchasing-suppliers.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-supplier-simulation.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-supplier-suggestions.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-document-archive-catalog.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-document-archive-continuation.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-document-archive-journal.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-document-archive-review.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-issued-file-checks.ts': 'owner/manager; purchasing gate is manager',
  'src/lib/d1-prepared-file-checks.ts': 'owner/manager; purchasing gate is manager',
};
const readers = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(name) && /\bmemberships\b/.test(readFileSync(path, 'utf8')))
      readers.push(path);
  }
})('src');
assert.deepEqual(
  readers.filter((path) => path !== 'src/db/schema.ts').sort(),
  Object.keys(MEMBERSHIP_READERS).sort(),
  'Every file that reads memberships is reviewed for levels',
);
for (const path of Object.keys(MEMBERSHIP_READERS).filter((p) => p.startsWith('src/lib/d1-'))) {
  const source = readFileSync(path, 'utf8');
  if (/role\s*=\s*'owner'/.test(source))
    assert.match(
      source,
      /sessionLevel|ownerLevel|options\.level/,
      `${path}: owner checks use the level`,
    );
}

// --- The rules themselves.
const sessionModule = `${out}/session-level.mjs`;
await build({
  entryPoints: ['src/lib/session-level.ts'],
  outfile: sessionModule,
  bundle: true,
  platform: 'node',
  format: 'esm',
});
const levels = await import('../' + sessionModule);
const cap = {
  staff: { owner: 'employee', manager: 'employee', employee: 'employee' },
  manager: { owner: 'manager', manager: 'manager', employee: 'employee' },
  owner: { owner: 'owner', manager: 'manager', employee: 'employee' },
};
for (const level of ['staff', 'manager', 'owner'])
  for (const role of ['owner', 'manager', 'employee'])
    assert.equal(levels.cappedRole(role, level), cap[level][role], `${role} at ${level}`);
assert.equal(levels.cappedRole('admin', 'owner'), null);
assert.equal(levels.cappedRole(undefined, 'owner'), null);
assert.equal(levels.sessionLevel(null), 'owner', 'No level is the password session of today');
assert.equal(levels.sessionLevel({ level: 'staff' }), 'staff');
assert.equal(levels.sessionLevel({ level: 'boss' }), 'owner');
assert.equal(levels.actsAsOwner('owner', 'manager'), false);
assert.equal(levels.actsAsOwner('owner', 'owner'), true);

// --- Every company route, called for real with the café account at each level.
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
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');
for (const [user, company, role] of [
  ['u-cafe', 'a', 'owner'],
  ['u-staff', 'a', 'employee'],
  ['u-other', 'b', 'owner'],
])
  sql
    .prepare('INSERT INTO memberships(user_id,company_id,role) VALUES(?,?,?)')
    .run(user, company, role);
globalThis.levelsDb = {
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
globalThis.levelsEnv = { APP_ORIGIN: 'https://app.local' };
const plugin = {
  name: 'levels',
  setup(b) {
    b.onResolve(
      {
        filter:
          /^cloudflare:workers$|^next\/headers$|^next\/navigation$|^@\/db\/raw$|^@\/lib\/chatgpt-auth$/,
      },
      (a) => ({ path: a.path, namespace: 'levels' }),
    );
    b.onLoad({ filter: /.*/, namespace: 'levels' }, (a) => ({
      contents:
        a.path === 'next/headers'
          ? 'export async function headers(){return new Headers()}'
          : a.path === 'next/navigation'
            ? 'export function redirect(path){throw new Error(path)}'
            : a.path === 'cloudflare:workers'
              ? 'export const env=globalThis.levelsEnv'
              : a.path === '@/db/raw'
                ? 'export function database(){return globalThis.levelsDb}'
                : 'export const getChatGPTUser=async()=>globalThis.levelsUser;export const requireChatGPTUser=async()=>globalThis.levelsUser',
    }));
  },
};
const gated = Object.keys(FAMILY).concat(
  Object.keys(OWN_CHECK).filter((r) => r !== 'clover/callback'),
);
writeFileSync(
  `${out}/entry.ts`,
  gated
    .map((route, i) => `export * as r${i} from '../../src/app/api/${route}/route';`)
    .concat("export { permitted, routePermission } from '../../src/lib/authorization';")
    .join('\n'),
);
await build({
  entryPoints: [`${out}/entry.ts`],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  plugins: [plugin],
  logLevel: 'error',
  define: { __PANTRACK_LOCAL_AUTH_KEY__: '""' },
});
const m = await import(`../${out}/bundle.mjs`);
const modules = Object.fromEntries(gated.map((route, i) => [route, m[`r${i}`]]));

const REFUSED = 'You do not have permission for this company action.';
const ACTIONS = {
  deliveries: ['count', 'approve'],
  'run-out': ['report', 'confirm'],
  'count-review': ['keep', 'undo'],
  'menu-prices': ['set'],
  // Invoices are off here (no private storage), so every answer is refused before any price;
  // their one Staff price exception (decision 0017) is tested in supplier-invoice-lines.mjs.
  invoices: ['add', 'remove', 'lines', 'read', 'confirm'],
  automation: ['run', 'pause', 'save'],
  purchasing: ['create', 'approve_over_cap', 'hold_note'],
  companies: ['rename'],
  'staff-names': ['add', 'remove', 'setEnabled'],
  'stock-summary': ['set_consent', 'set_time_zone'],
  inventory: ['countExact', 'packageStockExact', 'movementExact', 'configureExact'],
  devices: ['register', 'disconnect', 'leave', 'setPins', 'changePin', 'unlock', 'lock', 'active'],
};
// What each level may do (decision 0013), written out rather than derived from the code.
const ALLOWED = {
  // Staff count stock without approval (decision 0013, step S5).
  staff: ['read', 'recordWaste', 'countDeliveries', 'reportRunOut', 'countStock'],
  manager: [
    'read',
    'recordWaste',
    'countDeliveries',
    'reportRunOut',
    'countStock',
    'operate',
    'pause',
  ],
  owner: [
    'read',
    'recordWaste',
    'countDeliveries',
    'reportRunOut',
    'countStock',
    'operate',
    'pause',
    'integrations',
    'members',
    'finance',
    'spending',
  ],
};
const call = async (route, method, body, user) => {
  globalThis.levelsUser = user;
  const url =
    `https://app.local/api/${route}` +
    (method === 'GET' || method === 'DELETE' ? '?companyId=' + body.companyId : '');
  const response = await modules[route][method](
    new Request(url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.local' },
      body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body),
    }),
  );
  let json = {};
  try {
    json = await response.clone().json();
  } catch {}
  return { status: response.status, error: json.error, text: JSON.stringify(json) };
};
const silence = console.error;
console.error = () => {};
let checked = 0;
// Staff never receive prices or costs (decision 0013). The café's catalog has a product with an
// unmistakable price; no answer Staff can get may contain it, or any price or cost field.
const PRICE = 98765;
sql.prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)').run(
  'a',
  'priced',
  JSON.stringify({
    id: 'priced',
    name: 'Priced beans',
    supplier: 'Roaster',
    sku: 'R-1',
    pack: 'bag',
    unit: 'bag',
    price: PRICE,
    priceKnown: true,
    category: 'Coffee',
    url: '',
    sample: false,
  }),
);
const MONEY =
  /"(price|priceKnown|priceEstimate|unitPrice|[A-Za-z_]*[Cc]ost[A-Za-z_]*|total[A-Za-z_]*|spend[A-Za-z_]*)"\s*:/;
let staffAnswers = 0;
const noMoney = (result, what) => {
  assert.ok(!result.text.includes(String(PRICE)), `${what}: a price was sent to Staff`);
  assert.doesNotMatch(result.text, MONEY, `${what}: a price or cost field was sent to Staff`);
  staffAnswers++;
};
try {
  for (const [route, family] of Object.entries(FAMILY)) {
    for (const method of methods[route]) {
      const actions = method === 'GET' ? [undefined] : (ACTIONS[family] ?? ['x']);
      for (const action of actions) {
        // The companies route names the café in `id`.
        const body =
          family === 'companies'
            ? { id: 'a', action, name: 'Renamed' }
            : { companyId: 'a', ...(action ? { action } : {}) };
        const anonymous = await call(route, method, body, null);
        assert.equal(anonymous.status, 401, `${route} ${method} signed out`);
        // The café list needs no café; it is checked separately below.
        if (family === 'companies' && method === 'GET') continue;
        const other = await call(route, method, body, { userId: 'u-other', level: 'owner' });
        assert.equal(other.status, 403, `${route} ${method} ${action}: another café`);
        assert.equal(other.error, REFUSED);
        const permission = m.routePermission(family, method, action);
        for (const level of ['staff', 'manager', 'owner']) {
          const result = await call(route, method, body, { userId: 'u-cafe', level });
          const allowed = ALLOWED[level].includes(permission);
          if (allowed) {
            assert.notEqual(
              result.error,
              REFUSED,
              `${route} ${method} ${action ?? ''} passes at ${level}`,
            );
            if (level === 'staff') noMoney(result, `${route} ${method} ${action ?? ''}`);
          } else {
            assert.equal(
              result.status,
              403,
              `${route} ${method} ${action ?? ''} refused at ${level}`,
            );
            assert.equal(result.error, REFUSED);
          }
          checked++;
        }
        // A staff member's own account stays an employee even at Owner level.
        const employee = await call(route, method, body, { userId: 'u-staff', level: 'owner' });
        if (ALLOWED.staff.includes(permission)) {
          assert.notEqual(employee.error, REFUSED, route);
          noMoney(employee, `${route} ${method} ${action ?? ''} (employee account)`);
        } else
          assert.equal(employee.error, REFUSED, `${route} ${method} ${action ?? ''}: employee`);
      }
    }
  }

  // The price check above is real: the same catalog at Manager level carries the price.
  const managerCatalog = await call(
    'workspace',
    'GET',
    { companyId: 'a' },
    { userId: 'u-cafe', level: 'manager' },
  );
  assert.ok(managerCatalog.text.includes(String(PRICE)), 'Managers see prices');
  const staffCatalog = await call(
    'workspace',
    'GET',
    { companyId: 'a' },
    { userId: 'u-cafe', level: 'staff' },
  );
  assert.ok(staffCatalog.text.includes('Priced beans'), 'Staff see the product, without its price');
  assert.ok(staffAnswers > 40, `checked ${staffAnswers} answers Staff can get`);

  // Reorder suggestions carry price estimates: closed to Staff whatever the test data holds.
  for (const method of ['GET', 'POST'])
    assert.equal(m.permitted('employee', m.routePermission('replenishment', method)), false);

  // Decisions spelled out: what a Manager-level session on the café account may not do.
  for (const [family, method, action] of [
    ['spending-limits', 'GET'],
    ['spending-limits', 'POST', 'set_limits'],
    ['stock-summary', 'GET'],
    ['stock-summary', 'POST', 'set_consent'],
    ['stock-summary', 'POST', 'set_time_zone'],
    ['purchasing', 'POST', 'approve_over_cap'],
    ['clover', 'POST'],
    ['payments', 'GET'],
    ['register', 'POST'],
    ['waste-photo', 'POST'],
    ['members', 'POST'],
  ])
    assert.equal(m.permitted('manager', m.routePermission(family, method, action)), false, family);
  for (const [family, method, action] of [
    ['inventory', 'GET'],
    ['waste', 'POST'],
    ['run-out', 'POST', 'report'],
    ['deliveries', 'POST', 'count'],
  ])
    assert.equal(m.permitted('employee', m.routePermission(family, method, action)), true, family);

  // The café list shows the capped role; creating or renaming a café needs Owner level.
  for (const [level, role] of [
    ['staff', 'employee'],
    ['manager', 'manager'],
    ['owner', 'owner'],
  ]) {
    globalThis.levelsUser = { userId: 'u-cafe', level };
    const list = await (
      await modules.companies.GET(new Request('https://app.local/api/companies'))
    ).json();
    assert.deepEqual(
      list.companies.map((c) => [c.id, c.role]),
      [['a', role]],
      level,
    );
  }
  for (const level of ['staff', 'manager']) {
    const created = await call(
      'companies',
      'POST',
      { action: 'create', id: crypto.randomUUID(), name: 'New café' },
      { userId: 'u-cafe', level },
    );
    assert.equal(created.status, 403, `create at ${level}`);
  }
  const created = await call(
    'companies',
    'POST',
    { action: 'create', id: crypto.randomUUID(), name: 'New café' },
    { userId: 'u-cafe', level: 'owner' },
  );
  assert.equal(created.status, 200, 'An Owner-level session creates a café as before');

  // A route that shapes its answer by role uses the capped role: orders are a
  // Manager's, so a Staff-level session on the café account gets none.
  sql
    .prepare('INSERT INTO orders(owner,id,data,created) VALUES(?,?,?,?)')
    .run('a', 'o1', JSON.stringify({ id: 'o1', items: [], total: 0 }), 'now');
  for (const [level, orders] of [
    ['staff', 0],
    ['manager', 1],
    ['owner', 1],
  ]) {
    globalThis.levelsUser = { userId: 'u-cafe', level };
    const view = await (
      await modules.workspace.GET(new Request('https://app.local/api/workspace?companyId=a'))
    ).json();
    assert.equal(view.orders.length, orders, `workspace orders at ${level}`);
  }

  // Routes with their own check: members and Clover webhook setup.
  for (const level of ['staff', 'manager', 'owner']) {
    globalThis.levelsUser = { userId: 'u-cafe', level };
    const members = await (
      await modules.members.GET(new Request('https://app.local/api/members?companyId=a'))
    ).json();
    assert.equal(members.members.length > 0, level === 'owner', `members list at ${level}`);
    const invite = await call(
      'members',
      'POST',
      { action: 'invite', companyId: 'a', email: 'x@example.test', role: 'employee' },
      { userId: 'u-cafe', level },
    );
    if (level === 'owner') assert.notEqual(invite.status, 403);
    else assert.equal(invite.status, 403, `invite at ${level}`);
    const setup = await modules['clover/webhook/setup'].GET(
      new Request('https://app.local/api/clover/webhook/setup?companyId=a'),
    );
    if (level === 'owner') assert.notEqual(setup.status, 403);
    else assert.equal(setup.status, 403, `Clover webhook setup at ${level}`);
  }
} finally {
  console.error = silence;
}
assert.ok(checked > 200, `checked ${checked} route calls`);

// --- Owner-only checks inside the purchasing services also need Owner level.
writeFileSync(
  `${out}/services.ts`,
  `export { D1PoCartSpendingLimits } from '../../src/lib/d1-po-cart-spending-limits';
export { D1PoCartConfirmations } from '../../src/lib/d1-po-cart-confirmations';
export { D1PoCartAuthorizations } from '../../src/lib/d1-po-cart-authorizations';`,
);
await build({
  entryPoints: [`${out}/services.ts`],
  outfile: `${out}/services.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  plugins: [plugin],
  logLevel: 'error',
});
const services = await import(`../${out}/services.mjs`);
const db = globalThis.levelsDb;
for (const level of ['staff', 'manager', 'owner']) {
  const limits = new services.D1PoCartSpendingLimits(db, {
    identity: async () => ({ userId: 'u-cafe', level }),
  });
  if (level === 'owner') assert.ok(await limits.get({ companyId: 'a' }), 'The owner sees limits');
  else await assert.rejects(limits.get({ companyId: 'a' }), (e) => e.code === 'forbidden', level);
  const confirmations = new services.D1PoCartConfirmations(db, {
    identity: async () => 'u-cafe',
    level: async () => level,
  });
  if (level === 'owner') assert.equal(await confirmations.owner('a'), 'u-cafe');
  else await assert.rejects(confirmations.owner('a'), (e) => e.code === 'forbidden', level);
}
sql
  .prepare(
    "INSERT INTO company_time_zones(company_id,version,time_zone,actor,created_at,operation_id,fingerprint) VALUES('a',1,'America/New_York','u-cafe','2026-12-01T12:00:00.000Z',?,'tz')",
  )
  .run(crypto.randomUUID());
for (const [level, shown] of [
  ['manager', false],
  ['owner', true],
]) {
  const authorizations = new services.D1PoCartAuthorizations(db, {
    identity: async () => 'u-cafe',
    level: async () => level,
  });
  await assert.rejects(
    authorizations.ownerLimits(
      'a',
      'u-cafe',
      { perOrderMinor: 1000 },
      5000,
      '2026-12-02T12:00:00.000Z',
    ),
    (e) => e.code === 'limit_exceeded' && /\$/.test(e.message) === shown,
    `limit amounts shown at ${level}: ${shown}`,
  );
}
console.log(`PASS: session levels cap every route (${checked} route calls at three levels).`);
