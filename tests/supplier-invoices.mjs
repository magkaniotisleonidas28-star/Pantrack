import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// R4b (decision 0017): every level adds and views supplier invoices; managers and the owner
// remove an unconfirmed one. Files stay in private storage for their café; photos must arrive
// prepared on the device; size and page limits; a retried upload adds no second invoice.
const out = '.sites-runtime/supplier-invoices';
mkdirSync(out, { recursive: true });
writeFileSync(
  `${out}/entry.ts`,
  `export * from '../../src/lib/supplier-invoice-contract';
export * from '../../src/lib/d1-supplier-invoices';
export { permitted, routePermission } from '../../src/lib/authorization';
export { GET, POST } from '../../src/app/api/invoices/route';`,
);
await build({
  entryPoints: [`${out}/entry.ts`],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: `${out}/bundle.mjs`,
  logLevel: 'error',
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve(
          { filter: /^cloudflare:workers$|^@\/(db\/raw|lib\/(chatgpt-auth|company-access|auth))$/ },
          (args) => ({ path: args.path, namespace: 'fixture' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
          contents:
            path === 'cloudflare:workers'
              ? 'export const env=new Proxy({},{get:(_t,k)=>globalThis.invoiceEnv[k]})'
              : path.endsWith('db/raw')
                ? 'export const database=()=>globalThis.invoiceDb'
                : path.endsWith('chatgpt-auth')
                  ? 'export const getChatGPTUser=async()=>globalThis.invoiceUser'
                  : path.endsWith('company-access')
                    ? 'export const companyAccess=async(user,company)=>globalThis.invoiceAccess(user,company)'
                    : 'export const audit=(...a)=>({run:async()=>{globalThis.invoiceAudit.push(a)}});export const csrf=()=>true',
        }));
      },
    },
  ],
});
const m = await import(`../${out}/bundle.mjs`);

// --- Shared rules.
assert.equal(m.keepUntil('2026-12-09'), '2033-12-09', 'kept seven years');
assert.equal(m.keepUntil('2028-02-29'), '2035-02-28', 'leap day');
assert.equal(m.calendarDay('2026-02-30'), null);
assert.equal(m.calendarDay('2026-02-28'), '2026-02-28');
const at = new Date('2026-12-09T12:00:00.000Z');
assert.equal(m.deliveryDayAllowed('2026-12-10', at), true, 'a café ahead of UTC');
assert.equal(m.deliveryDayAllowed('2026-12-11', at), false, 'no future days');
assert.equal(m.deliveryDayAllowed('2025-11-04', at), true, '400 days back');
assert.equal(m.deliveryDayAllowed('2025-11-03', at), false, 'older than 400 days');
assert.equal(m.INVOICE_PHOTO_MAX_SIDE > 1568, true, 'larger than waste photos');

let seed = 1;
const jpeg = (size = 400) => {
  const head = [
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
  ];
  const bytes = new Uint8Array(Math.max(size, 30));
  bytes.set(head);
  bytes.set([0xff, 0xda, 0x00, 0x08], head.length);
  for (let i = head.length + 4; i < bytes.length; i++) bytes[i] = (seed * 31 + i) % 251;
  seed++;
  return bytes;
};
const exif = () => {
  const bytes = jpeg();
  bytes.set([0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0, 0], 2);
  return bytes;
};
const pdf = (size = 600) => {
  const bytes = new Uint8Array(size).fill(0x20);
  bytes.set(new TextEncoder().encode('%PDF-1.7\n'));
  bytes[size - 1] = seed++ % 255;
  return bytes;
};
const hasExif = (bytes) => Buffer.from(bytes).includes(Buffer.from('Exif'));
const plain = jpeg();
assert.deepEqual(m.jpegWithoutMetadata(plain), plain, 'a prepared photo is stored as it is');
const camera = exif();
assert.ok(hasExif(camera));
const cleaned = m.jpegWithoutMetadata(camera);
assert.ok(cleaned && !hasExif(cleaned), 'hidden details (location) are dropped');
assert.deepEqual([...cleaned.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xda], 'the picture is kept');
assert.equal(m.jpegWithoutMetadata(pdf()), null);
assert.equal(m.jpegWithoutMetadata(plain.subarray(0, 12)), null, 'a cut-off photo is refused');
assert.equal(m.looksLikePdf(pdf()), true);
assert.equal(m.looksLikePdf(jpeg()), false, 'checked by its bytes, not its name');

// --- The route, for real, on an in-memory database and a pretend private store.
class Statement {
  constructor(database, query, values = []) {
    Object.assign(this, { database, query, values });
  }
  bind(...values) {
    if (values.length > 100) throw new Error('D1 maximum bound parameters exceeded');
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
let beforeBatch = null;
globalThis.invoiceDb = {
  prepare: (query) => new Statement(sql, query),
  batch: async (statements) => {
    const hook = beforeBatch;
    beforeBatch = null;
    if (hook) await hook();
    sql.exec('BEGIN IMMEDIATE');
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
for (const id of ['a', 'b'])
  sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');

class Bucket {
  objects = new Map();
  puts = 0;
  failPut = false;
  failDelete = false;
  async put(key, bytes, options) {
    if (this.failPut) throw new Error('storage down');
    this.puts++;
    if (options?.onlyIf?.etagDoesNotMatch === '*' && this.objects.has(key)) return null;
    assert.equal(options.httpMetadata.cacheControl, 'private, no-store');
    this.objects.set(key, { bytes: new Uint8Array(bytes), meta: options });
    return { key, size: bytes.byteLength };
  }
  async head(key) {
    const object = this.objects.get(key);
    return object ? { key, size: object.bytes.byteLength } : null;
  }
  async get(key) {
    const object = this.objects.get(key);
    if (!object) return null;
    return {
      key,
      size: object.bytes.byteLength,
      body: { cancel: async () => {} },
      arrayBuffer: async () => object.bytes.slice().buffer,
    };
  }
  async delete(keys) {
    if (this.failDelete) throw new Error('storage down');
    for (const key of [].concat(keys)) this.objects.delete(key);
  }
}
const bucket = new Bucket();
globalThis.invoiceEnv = { PANTRACK_INVOICES: 'enabled', INVOICE_FILES: bucket };
globalThis.invoiceAudit = [];
// One café account at each level in café a, the owner of café b, and an employee of café a.
const ROLES = { staff: 'employee', manager: 'manager', owner: 'owner' };
globalThis.invoiceAccess = (user, company) =>
  user.userId === 'u-other'
    ? company === 'b'
      ? { role: 'owner' }
      : null
    : company === 'a'
      ? { role: ROLES[user.level] }
      : null;
const staff = { userId: 'u-cafe', level: 'staff', deviceId: 'tablet-1' };
const manager = { userId: 'u-cafe', level: 'manager' };
const other = { userId: 'u-other', level: 'owner' };

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const call = async (method, body, user, query = '') => {
  globalThis.invoiceUser = user;
  const url =
    'https://app.local/api/invoices' +
    (method === 'GET' ? `?companyId=${body.companyId}${query}` : '');
  const response = await m[method](
    new Request(url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: 'https://app.local' },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    }),
  );
  const type = response.headers.get('Content-Type') ?? '';
  const json = type.includes('json') ? await response.clone().json() : null;
  return { status: response.status, json, response, text: JSON.stringify(json) };
};
const add = (files, user = staff, extra = {}) =>
  call(
    'POST',
    {
      companyId: 'a',
      action: 'add',
      operationId: crypto.randomUUID(),
      supplier: 'Northline Dairy',
      deliveredOn: new Date().toISOString().slice(0, 10),
      files: files.map(([mediaType, bytes]) => ({ mediaType, data: b64(bytes) })),
      ...extra,
    },
    user,
  );
const count = (table) => sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const MONEY =
  /"(price|priceKnown|priceEstimate|unitPrice|[A-Za-z_]*[Cc]ost[A-Za-z_]*|total[A-Za-z_]*|spend[A-Za-z_]*)"\s*:/;

// Levels: adding and viewing are every level's; removing is a manager's and the owner's.
for (const role of ['employee', 'manager', 'owner']) {
  assert.equal(m.permitted(role, m.routePermission('invoices', 'GET')), true, role);
  assert.equal(m.permitted(role, m.routePermission('invoices', 'POST', 'add')), true, role);
}
assert.equal(m.permitted('employee', m.routePermission('invoices', 'POST', 'remove')), false);
assert.equal(m.permitted('manager', m.routePermission('invoices', 'POST', 'remove')), true);
assert.equal(
  m.permitted('employee', m.routePermission('invoices', 'POST', 'other')),
  false,
  'an unknown action is not Staff’s',
);

// Signed out and another café.
assert.equal((await call('GET', { companyId: 'a' }, null)).status, 401);
assert.equal((await add([['image/jpeg', jpeg()]], null)).status, 401);
assert.equal((await call('GET', { companyId: 'a' }, other)).status, 403);
assert.equal((await add([['image/jpeg', jpeg()]], other)).status, 403);
assert.equal(count('supplier_invoices'), 0);

// Off unless switched on with private storage bound.
globalThis.invoiceEnv = { INVOICE_FILES: bucket };
assert.equal((await call('GET', { companyId: 'a' }, staff)).json.code, 'invoices_off');
globalThis.invoiceEnv = { PANTRACK_INVOICES: 'enabled' };
assert.equal((await add([['image/jpeg', jpeg()]])).json.code, 'invoices_off', 'no storage');
globalThis.invoiceEnv = { PANTRACK_INVOICES: 'enabled', INVOICE_FILES: bucket };
assert.deepEqual((await call('GET', { companyId: 'a' }, staff, '&view=status')).json, {
  ready: true,
  toCheck: 0,
});

// Staff add two photos. Before lines are saved (R4c), the answer and the list carry no prices:
// the invoice total is empty and there are no other money fields.
const page1 = jpeg(5000),
  page2 = jpeg(7000);
const operationId = crypto.randomUUID();
const body = {
  companyId: 'a',
  action: 'add',
  operationId,
  supplier: '  Northline   Dairy ',
  deliveredOn: new Date().toISOString().slice(0, 10),
  files: [
    { mediaType: 'image/jpeg', data: b64(page1) },
    { mediaType: 'image/jpeg', data: b64(page2) },
  ],
};
const first = await call('POST', body, staff);
assert.equal(first.status, 200, first.text);
assert.equal(first.json.replayed, false);
const invoice = first.json.invoice;
assert.equal(invoice.id, operationId);
assert.equal(invoice.supplier, 'Northline Dairy', 'spaces tidied');
assert.equal(invoice.kind, 'photos');
assert.equal(invoice.addedLevel, 'staff');
assert.equal(invoice.status, 'unconfirmed');
assert.deepEqual(
  invoice.pages.map((p) => [p.page, p.mediaType, p.bytes]),
  [
    [1, 'image/jpeg', 5000],
    [2, 'image/jpeg', 7000],
  ],
);
assert.equal(invoice.keepUntil, m.keepUntil(invoice.deliveredOn), 'keep-until stored now');
assert.doesNotMatch(first.text, MONEY);
const stored = sql.prepare('SELECT * FROM supplier_invoices WHERE id=?').get(operationId);
assert.equal(stored.added_by, 'u-cafe');
assert.equal(stored.device_id, 'tablet-1');
assert.equal(bucket.objects.size, 2);
for (const key of bucket.objects.keys()) {
  assert.match(key, /^pantrack-invoices\/v1\/[a-f0-9]{64}\//);
  assert.ok(!key.includes('/a/'), 'the café id is hashed in the key');
}
assert.ok(
  globalThis.invoiceAudit.some(
    ([company, , what]) => company === 'a' && what === 'invoices.succeeded',
  ),
  'adding is in the café’s audit log',
);

// A retried upload returns the same invoice and stores nothing more.
const puts = bucket.puts;
const again = await call('POST', body, staff);
assert.equal(again.status, 200);
assert.equal(again.json.replayed, true);
assert.equal(again.json.invoice.id, operationId);
assert.equal(bucket.puts, puts, 'a replay writes no file');
assert.equal(count('supplier_invoices'), 1);
assert.equal(count('supplier_invoice_files'), 2);
// The same operation id with different pages is refused, and nothing is written.
const changed = await call('POST', { ...body, files: [body.files[0]] }, staff);
assert.equal(changed.status, 409);
assert.equal(bucket.puts, puts);

// Every level sees the list and opens the pages, bytes as sent.
for (const user of [staff, manager, { userId: 'u-cafe', level: 'owner' }]) {
  const list = await call('GET', { companyId: 'a' }, user);
  assert.equal(list.status, 200);
  assert.deepEqual(
    list.json.invoices.map((i) => i.id),
    [operationId],
  );
  assert.doesNotMatch(list.text, MONEY);
  assert.equal(list.json.invoices[0].invoiceTotal, null);
}
const opened = await call('GET', { companyId: 'a' }, staff, `&invoiceId=${operationId}&page=2`);
assert.equal(opened.status, 200);
assert.equal(opened.response.headers.get('Content-Type'), 'image/jpeg');
assert.equal(opened.response.headers.get('Cache-Control'), 'private, no-store');
assert.equal(opened.response.headers.get('X-Content-Type-Options'), 'nosniff');
assert.deepEqual(new Uint8Array(await opened.response.arrayBuffer()), page2);
assert.equal(
  (await call('GET', { companyId: 'a' }, staff, `&invoiceId=${operationId}&page=3`)).status,
  404,
);
// Another café never reaches this café's files, even with the invoice id.
assert.equal(
  (await call('GET', { companyId: 'a' }, other, `&invoiceId=${operationId}&page=1`)).status,
  403,
);
assert.equal(
  (await call('GET', { companyId: 'b' }, other, `&invoiceId=${operationId}&page=1`)).status,
  404,
);
assert.deepEqual((await call('GET', { companyId: 'b' }, other)).json.invoices, []);

// One PDF, checked by its first bytes.
const file = pdf(9000);
const pdfAdd = await add([['application/pdf', file]], manager, { supplier: 'Borough Coffee Co.' });
assert.equal(pdfAdd.status, 200, pdfAdd.text);
assert.equal(pdfAdd.json.invoice.kind, 'pdf');
assert.equal(pdfAdd.json.invoice.addedLevel, 'manager');
const pdfOpen = await call(
  'GET',
  { companyId: 'a' },
  staff,
  `&invoiceId=${pdfAdd.json.invoice.id}&page=1`,
);
assert.equal(pdfOpen.response.headers.get('Content-Type'), 'application/pdf');
assert.match(pdfOpen.response.headers.get('Content-Disposition'), /^inline; filename="invoice-/);
assert.deepEqual(new Uint8Array(await pdfOpen.response.arrayBuffer()), file);

// Refusals: nothing is stored for any of them.
const before = [count('supplier_invoices'), bucket.objects.size];
const refused = async (files, status, code, extra) => {
  const result = await add(files, staff, extra);
  assert.equal(result.status, status, result.text);
  if (code) assert.equal(result.json.code, code);
};
const notPdf = jpeg();
await refused([['application/pdf', notPdf]], 400, 'invalid_request');
await refused([['image/jpeg', pdf()]], 400, 'invalid_request');
await refused([['image/jpeg', plain.subarray(0, 12)]], 400, 'invalid_request');
await refused([['image/jpeg', jpeg(m.INVOICE_PHOTO_MAX_BYTES + 1)]], 413, 'too_large');
await refused([['application/pdf', pdf(m.INVOICE_PDF_MAX_BYTES + 1)]], 413, 'too_large');
await refused(
  [
    ['application/pdf', pdf()],
    ['image/jpeg', jpeg()],
  ],
  400,
  'invalid_request',
);
await refused(
  Array.from({ length: m.INVOICE_MAX_PHOTOS + 1 }, () => ['image/jpeg', jpeg()]),
  400,
);
await refused([], 400);
await refused([['image/jpeg', jpeg()]], 400, 'invalid_request', { supplier: '   ' });
await refused([['image/jpeg', jpeg()]], 400, 'invalid_request', { deliveredOn: '2099-01-01' });
await refused([['image/jpeg', jpeg()]], 400, 'invalid_request', { deliveredOn: '2026-02-30' });
await refused([['image/jpeg', jpeg()]], 400, undefined, { operationId: 'not-a-uuid' });
assert.deepEqual([count('supplier_invoices'), bucket.objects.size], before);
// A photo that still carries hidden details is stored without them.
const withExif = await add([['image/jpeg', exif()]]);
assert.equal(withExif.status, 200, withExif.text);
const exifKey = sql
  .prepare('SELECT object_key FROM supplier_invoice_files WHERE invoice_id=?')
  .get(withExif.json.invoice.id).object_key;
assert.ok(!hasExif(bucket.objects.get(exifKey).bytes), 'no Exif in storage');
assert.equal(withExif.json.invoice.pages[0].bytes, bucket.objects.get(exifKey).bytes.byteLength);
const eight = await add(
  Array.from({ length: m.INVOICE_MAX_PHOTOS }, () => ['image/jpeg', jpeg()]),
  staff,
);
assert.equal(eight.status, 200, 'eight pages is the limit, and allowed');

// Storage down: refused before anything is recorded; the same upload then succeeds.
const retryId = crypto.randomUUID();
const retryBody = {
  ...body,
  operationId: retryId,
  files: [{ mediaType: 'image/jpeg', data: b64(jpeg()) }],
};
bucket.failPut = true;
const down = await call('POST', retryBody, staff);
assert.equal(down.status, 503);
assert.equal(
  sql.prepare('SELECT COUNT(*) AS n FROM supplier_invoices WHERE id=?').get(retryId).n,
  0,
);
bucket.failPut = false;
assert.equal((await call('POST', retryBody, staff)).json.replayed, false);
// Two tries landing together: the later one returns the first one's invoice.
const raceId = crypto.randomUUID();
const raceBody = {
  ...body,
  operationId: raceId,
  files: [{ mediaType: 'image/jpeg', data: b64(jpeg()) }],
};
beforeBatch = async () => {
  const inner = await call('POST', raceBody, staff);
  assert.equal(inner.json.replayed, false);
};
const raced = await call('POST', raceBody, staff);
assert.equal(raced.status, 200, raced.text);
assert.equal(raced.json.replayed, true);
assert.equal(
  sql.prepare('SELECT COUNT(*) AS n FROM supplier_invoices WHERE id=?').get(raceId).n,
  1,
);

// Supplier names: from products (not removed ones), the supplier list and earlier invoices.
for (const [id, supplier, removedAt] of [
  ['milk', 'Northline Dairy', null],
  ['cups', 'service supply', null],
  ['cups2', 'Service Supply', null],
  ['gone', 'Old Supplier', '2026-01-01T00:00:00.000Z'],
])
  sql
    .prepare('INSERT INTO products(owner,id,data) VALUES(?,?,?)')
    .run('a', id, JSON.stringify({ id, name: id, supplier, price: 98765, removedAt }));
sql
  .prepare(
    "INSERT INTO purchasing_suppliers(company_id,id,version,status,name,updated_at) VALUES('a','s1',1,'active','Green Valley','now')",
  )
  .run();
const names = (await call('GET', { companyId: 'a' }, staff)).json;
// One spelling per supplier, whichever capitals came first.
assert.deepEqual(
  names.suppliers.map((name) => name.toLowerCase()),
  ['borough coffee co.', 'green valley', 'northline dairy', 'service supply'],
);
assert.doesNotMatch(JSON.stringify(names), /98765/, 'no product price reaches the list');

// Removing: Staff can't; a manager removes an unconfirmed one; it is recorded and its files go.
const target = pdfAdd.json.invoice.id;
const remove = (user, id = target) =>
  call('POST', { companyId: 'a', action: 'remove', invoiceId: id }, user);
const staffRemove = await remove(staff);
assert.equal(staffRemove.status, 403);
const keys = sql
  .prepare('SELECT object_key FROM supplier_invoice_files WHERE invoice_id=?')
  .all(target)
  .map((r) => r.object_key);
assert.ok(keys.every((key) => bucket.objects.has(key)));
bucket.failDelete = true;
const partly = await remove(manager);
assert.equal(partly.status, 200);
assert.deepEqual(partly.json, { removed: true, filesCleared: false });
assert.ok(
  !(await call('GET', { companyId: 'a' }, staff)).json.invoices.some((i) => i.id === target),
  'a removed invoice leaves the list',
);
assert.equal(
  (await call('GET', { companyId: 'a' }, manager, `&invoiceId=${target}&page=1`)).status,
  404,
  'its pages no longer open',
);
bucket.failDelete = false;
assert.deepEqual((await remove(manager)).json, { removed: true, filesCleared: true });
assert.ok(
  keys.every((key) => !bucket.objects.has(key)),
  'files deleted',
);
const removed = sql.prepare('SELECT * FROM supplier_invoices WHERE id=?').get(target);
assert.equal(removed.status, 'removed');
assert.equal(removed.removed_by, 'u-cafe');
assert.ok(removed.removed_at && removed.files_removed_at);
assert.deepEqual((await remove(manager)).json, { removed: true, filesCleared: true }, 'again');
assert.equal((await remove(manager, crypto.randomUUID())).status, 404);
assert.equal(
  (await call('POST', { companyId: 'b', action: 'remove', invoiceId: operationId }, other)).status,
  404,
  'another café cannot remove this café’s invoice',
);

// The database keeps invoices as added.
assert.throws(() =>
  sql.prepare("UPDATE supplier_invoices SET supplier_name='X' WHERE id=?").run(operationId),
);
assert.throws(() =>
  sql.prepare("UPDATE supplier_invoices SET status='unconfirmed' WHERE id=?").run(target),
);
assert.throws(() => sql.prepare('DELETE FROM supplier_invoices WHERE id=?').run(operationId));
assert.throws(() =>
  sql.prepare('DELETE FROM supplier_invoice_files WHERE invoice_id=?').run(operationId),
);
assert.throws(() =>
  sql.prepare('UPDATE supplier_invoice_files SET byte_size=1 WHERE invoice_id=?').run(operationId),
);
assert.throws(
  () =>
    sql
      .prepare(
        "INSERT INTO supplier_invoice_files(company_id,invoice_id,page,sha256,media_type,byte_size,object_key) VALUES('a',?,2,'x','application/pdf',1,'k')",
      )
      .run(target),
  'no pages added to a removed invoice',
);
assert.throws(
  () =>
    sql
      .prepare(
        "INSERT INTO supplier_invoices(company_id,id,supplier_name,delivered_on,keep_until,file_kind,page_count,fingerprint,status,added_by,added_level,added_at) VALUES('a','z','S','2026-01-01','2033-01-01','pdf',1,'f','removed','u','staff','now')",
      )
      .run(),
  'a new invoice starts unconfirmed',
);

console.log('Supplier invoices: levels, private files, limits, retries and removal passed.');
