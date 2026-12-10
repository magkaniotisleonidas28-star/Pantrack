// The built Worker in Cloudflare's local simulator, for checks that use it in a real browser.
// Run `pnpm build` first. Nothing leaves this machine: the sign-in provider is answered here,
// with a fictional owner, and every other request is refused and listed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer as createPortProbe } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const { Miniflare, Response: SimulatedResponse } = createRequire(
  createRequire(import.meta.url).resolve('wrangler/package.json'),
)('miniflare');

/** `bindings` adds or replaces server settings, such as PANTRACK_CAFE_ACCOUNTS (step S6). */
export async function builtSite({ bindings = {} } = {}) {
  const server = resolve('dist/server');
  assert.ok(existsSync(server + '/index.js'), 'Run pnpm build first.');
  const executablePath = [
    process.env.CHROME_PATH,
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].find((path) => path && existsSync(path));
  assert.ok(executablePath, 'A local Chromium browser is required. Set CHROME_PATH.');

  const probe = createPortProbe();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((done) => probe.close(done));
  // HTTPS with a throwaway certificate: the app accepts plain HTTP only on its development port.
  const origin = `https://127.0.0.1:${port}`;

  const files = readdirSync(server, { recursive: true })
    .map((name) => String(name).split(sep).join('/'))
    .filter((name) => name.endsWith('.js'));
  // A fresh throwaway database, migrated the same way as the local one.
  const state = mkdtempSync(resolve(tmpdir(), 'pantrack-built-site-'));
  const migrated = spawnSync(
    process.execPath,
    [
      ...['--import', './scripts/sites-env.mjs', 'node_modules/wrangler/bin/wrangler.js'],
      ...['d1', 'migrations', 'apply', 'DB', '--local', '--config', 'wrangler.local.jsonc'],
      ...['--persist-to', state],
    ],
    // Wrangler reprints the whole migration list after each batch. At 68 migrations that passed
    // Node's default 1 MB buffer, which stopped reading it: later migrations were skipped while
    // the exit still looked successful. Allow plenty, and refuse a cut-off run.
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 },
  );
  assert.ifError(migrated.error);
  assert.equal(migrated.status, 0, migrated.stderr);
  const databaseId = /"database_id":\s*"([^"]+)"/.exec(
    readFileSync('wrangler.local.jsonc', 'utf8'),
  )[1];
  const refused = [];
  const person = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'owner@example.test',
    email_confirmed_at: '2026-01-01T00:00:00Z',
  };
  const emails = [];
  let linkUsed = false;
  const simulator = new Miniflare({
    host: '127.0.0.1',
    port,
    https: true,
    compatibilityDate: '2026-05-15',
    compatibilityFlags: ['nodejs_compat'],
    modulesRoot: server,
    modules: ['index.js', ...files.filter((name) => name !== 'index.js')].map((name) => ({
      type: 'ESModule',
      path: resolve(server, name),
    })),
    d1Databases: { DB: databaseId },
    d1Persist: resolve(state, 'v3/d1'),
    assets: {
      directory: resolve('dist/client'),
      binding: 'ASSETS',
      routerConfig: { has_user_worker: true },
      assetConfig: { not_found_handling: 'none' },
    },
    bindings: {
      APP_ORIGIN: origin,
      AUTH_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
      SUPABASE_URL: 'https://local-check.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'local-check',
      CLOVER_ENVIRONMENT: 'sandbox',
      PANTRACK_EXACT_INVENTORY_PREVIEW: 'enabled',
      PANTRACK_PO_DRAFT_PREVIEW: 'enabled',
      PANTRACK_CLOVER_SYNC_ENABLED: 'disabled',
      ...bindings,
    },
    async outboundService(request) {
      const url = new URL(request.url);
      if (url.hostname === 'local-check.supabase.co') {
        if (url.pathname === '/auth/v1/token') {
          const body = await request.json();
          if (body.email !== person.email || body.password !== 'local-check-only-password')
            return SimulatedResponse.json({ error: 'invalid credentials' }, { status: 400 });
          return SimulatedResponse.json({ access_token: 'local', expires_in: 3600, user: person });
        }
        if (url.pathname === '/auth/v1/user') return SimulatedResponse.json(person);
        // One-time email links (the Owner PIN reset): "sending" records the address, and the
        // link with token hash 'local-check-pin-link' signs the person in once.
        if (url.pathname === '/auth/v1/otp') {
          const body = await request.json();
          emails.push(body.email);
          return SimulatedResponse.json({});
        }
        if (url.pathname === '/auth/v1/verify') {
          const body = await request.json();
          if (body.token_hash === 'local-check-pin-link' && body.type === 'email' && !linkUsed) {
            linkUsed = true;
            return SimulatedResponse.json({
              access_token: 'local',
              expires_in: 3600,
              user: person,
            });
          }
          return SimulatedResponse.json({ error: 'expired' }, { status: 403 });
        }
      }
      refused.push(url.href);
      return new SimulatedResponse('Refused by the local check.', { status: 503 });
    },
  });
  await simulator.ready;
  const database = await simulator.getD1Database('DB');
  return {
    origin,
    person,
    refused,
    emails,
    database,
    launch: () => chromium.launch({ executablePath, headless: true }),
    async signIn(page) {
      await page.locator('#auth-email').fill(person.email);
      await page.locator('#auth-password').fill('local-check-only-password');
      await page.locator('button.auth-submit').click();
    },
    async close() {
      await simulator.dispose();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
