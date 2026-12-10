import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// The invoices route for real (R4b, R4c): bundled with esbuild, on an in-memory SQLite database
// with every migration applied, a pretend private store, and fixture sign-in and café access.
// Café "a" has a café account at each level; "u-other" owns café "b".

export async function invoiceHarness(name, exports) {
  const out = `.sites-runtime/${name}`;
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/entry.ts`, exports);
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
            {
              filter: /^cloudflare:workers$|^@\/(db\/raw|lib\/(chatgpt-auth|company-access|auth))$/,
            },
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
  const m = await import(`../../${out}/bundle.mjs?${Date.now()}`);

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
  const db = {
    prepare: (query) => new Statement(sql, query),
    batch: async (statements) => {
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
  globalThis.invoiceDb = db;
  for (const id of ['a', 'b'])
    sql.prepare('INSERT INTO companies(id,name,created) VALUES(?,?,?)').run(id, id, 'now');

  class Bucket {
    objects = new Map();
    async put(key, bytes, options) {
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
      for (const key of [].concat(keys)) this.objects.delete(key);
    }
  }
  const bucket = new Bucket();
  globalThis.invoiceEnv = { PANTRACK_INVOICES: 'enabled', INVOICE_FILES: bucket };
  globalThis.invoiceAudit = [];
  const ROLES = { staff: 'employee', manager: 'manager', owner: 'owner' };
  globalThis.invoiceAccess = (user, company) =>
    user.userId === 'u-other'
      ? company === 'b'
        ? { role: 'owner' }
        : null
      : company === 'a'
        ? { role: ROLES[user.level] }
        : null;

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

  let seed = 1;
  /** A small, valid-looking JPEG with no hidden details. */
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
  const count = (table) => sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  return {
    m,
    sql,
    db,
    bucket,
    call,
    jpeg,
    count,
    staff: { userId: 'u-cafe', level: 'staff', deviceId: 'tablet-1' },
    manager: { userId: 'u-cafe', level: 'manager' },
    owner: { userId: 'u-cafe', level: 'owner' },
    other: { userId: 'u-other', level: 'owner' },
  };
}
