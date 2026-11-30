// Runs the built Worker in Cloudflare's local simulator and uses it in a real browser, to prove
// the browser protections are sent and don't break the app. Run `pnpm build` first. Nothing
// leaves this machine: the sign-in provider is answered here and every other request is refused.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createServer as createPortProbe } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, request } from 'playwright-core';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const { Miniflare, Response: SimulatedResponse } = createRequire(
  createRequire(import.meta.url).resolve('wrangler/package.json'),
)('miniflare');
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
const state = mkdtempSync(resolve(tmpdir(), 'pantrack-headers-'));
const migrated = spawnSync(
  process.execPath,
  [
    ...['--import', './scripts/sites-env.mjs', 'node_modules/wrangler/bin/wrangler.js'],
    ...['d1', 'migrations', 'apply', 'DB', '--local', '--config', 'wrangler.local.jsonc'],
    ...['--persist-to', state],
  ],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);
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
  },
  outboundService(request) {
    const url = new URL(request.url);
    if (url.hostname === 'local-check.supabase.co') {
      if (url.pathname === '/auth/v1/token')
        return SimulatedResponse.json({ access_token: 'local', expires_in: 3600, user: person });
      if (url.pathname === '/auth/v1/user') return SimulatedResponse.json(person);
    }
    refused.push(url.href);
    return new SimulatedResponse('Refused by the local check.', { status: 503 });
  },
});
let browser, embedder, plain;
try {
  await simulator.ready;

  // --- What is sent ------------------------------------------------------------------------
  plain = await request.newContext({ ignoreHTTPSErrors: true });
  const policyOf = async (path, headers) => {
    const response = await plain.get(origin + path, { headers });
    return { response, policy: response.headers()['content-security-policy'] ?? '' };
  };
  const home = await policyOf('/');
  assert.equal(home.response.status(), 200);
  const nonce = /'nonce-([^']+)'/.exec(home.policy)?.[1];
  assert.ok(nonce, 'A page has a nonce: ' + home.policy);
  assert.doesNotMatch(/script-src[^;]*/.exec(home.policy)[0], /unsafe/, 'No unsafe scripts');
  const html = await home.response.text();
  const inline = [...html.matchAll(/<script\b([^>]*)>/g)].filter(([, a]) => !/\ssrc=/.test(a));
  assert.ok(inline.length > 0);
  for (const [tag] of inline) assert.ok(tag.includes(`nonce="${nonce}"`), 'No nonce: ' + tag);
  const again = await policyOf('/', {
    'Content-Security-Policy': "script-src 'nonce-chosen-by-caller'",
    'Content-Security-Policy-Report-Only': "script-src 'nonce-chosen-by-caller'",
  });
  assert.ok(!again.policy.includes(nonce), 'Each request gets its own nonce');
  assert.ok(!(await again.response.text()).includes('chosen-by-caller'), 'A caller cannot set it');
  const asset = readdirSync('dist/client/_next/static/chunks').find((n) => n.endsWith('.js'));
  for (const [path, status] of [
    ['/', 200],
    ['/auth', 200],
    ['/invite', 200],
    ['/nope', 404],
    ['/api/companies', 401],
    ['/favicon.svg', 200],
    ['/_next/static/chunks/' + asset, 200],
  ]) {
    const { response, policy } = await policyOf(path);
    assert.equal(response.status(), status, path);
    assert.match(policy, /frame-ancestors 'none'/, path);
    assert.equal(response.headers()['x-frame-options'], 'DENY', path);
    assert.equal(response.headers()['x-content-type-options'], 'nosniff', path);
    assert.equal(response.headers()['referrer-policy'], 'no-referrer', path);
    assert.match(response.headers()['strict-transport-security'], /^max-age=31536000$/, path);
    if (path.startsWith('/_next/static/'))
      assert.match(response.headers()['cache-control'], /immutable/, 'Long cache is kept');
  }

  // --- The app still works -------------------------------------------------------------------
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  const violations = [];
  await context.exposeBinding('reportViolation', (_source, value) => violations.push(value));
  await context.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (event) =>
      window.reportViolation(`${event.effectiveDirective} ${event.blockedURI} ${event.sourceFile}`),
    ),
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.locator('#auth-email').fill(person.email);
  await page.locator('#auth-password').fill('local-check-only-password');
  await page.locator('button.auth-submit').click();
  await page.getByLabel('Company name').fill('Header check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.getByRole('heading', { name: /^Good / }).waitFor();
  const visited = [];
  const open = (name) =>
    page
      .locator(`button.sidebar-main-item[aria-label="${name}"]`)
      .first()
      .evaluate((b) => b.click());
  // Some menu items appear once the page knows which features are on.
  await page.locator('button.sidebar-main-item[aria-label="Purchase-order drafts"]').waitFor();
  const names = await page
    .locator('button.sidebar-main-item')
    .evaluateAll((items) => [...new Set(items.map((item) => item.getAttribute('aria-label')))]);
  for (const name of names) {
    await open(name);
    await page.waitForTimeout(700);
    visited.push(name);
    for (const section of await page.locator('.sidebar-subsections button').all()) {
      visited.push(name + ' / ' + (await section.innerText()).split('\n')[0]);
      await section.evaluate((button) => button.click());
      await page.waitForTimeout(400);
    }
  }
  assert.ok(visited.length >= 18, 'Visited: ' + visited.join(', '));
  // Dialogs, menus and inline styles.
  await page.locator('.company-menu-trigger').click();
  await page.getByRole('menuitem', { name: 'Members' }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('button[aria-label="Switch to dark mode"]').first().click();
  // An order saved and downloaded: a blob made in the browser.
  await open('New order');
  await page.locator('main button:has(svg.lucide-plus):visible').first().click();
  await page.getByRole('button', { name: 'Review order' }).click();
  await page.getByRole('button', { name: 'Save prepared order' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Export / })
    .first()
    .waitFor();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('dialog')
      .getByRole('button', { name: /^Export / })
      .first()
      .click(),
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/);
  await page.keyboard.press('Escape');
  // PDF and Excel files built in the browser from a saved purchase-order draft.
  const saved = await page.evaluate(async () => {
    const { companies } = await (await fetch('/api/companies')).json();
    const companyId = companies[0].id;
    const response = await fetch('/api/purchase-orders?companyId=' + companyId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        companyId,
        operationId: crypto.randomUUID(),
        source: 'manual',
        supplier: {
          id: 'fictional',
          name: 'Fictional header-check supplier',
          email: 'orders@example.invalid',
          accountId: 'DEMO',
          locationId: 'Practice café',
          deliveryAddress: '123 Example Street',
        },
        capMinor: '10000',
        notes: 'Fictional only',
        lines: [
          {
            kind: 'non_stock',
            sku: 'BAGS',
            description: 'Delivery bags',
            unitLabel: 'case',
            packs: '2',
            estimatedUnitMinor: '100',
          },
        ],
      }),
    });
    return response.status;
  });
  assert.equal(saved, 200);
  await open('Home');
  await open('Purchase-order drafts');
  await page.getByText('Fictional header-check supplier').first().waitFor();
  await page.locator('.po-list-row button').first().click();
  for (const [button, ending] of [
    ['Download PDF', /\.pdf$/],
    ['Download Excel', /\.xlsx$/],
  ]) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button }).click(),
    ]);
    assert.match(file.suggestedFilename(), ending);
  }
  assert.deepEqual(violations, [], 'Using the app breaks no rule');
  assert.deepEqual(pageErrors, []);

  // --- The protections hold --------------------------------------------------------------------
  const injected = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.injectedRan = true';
    document.body.append(script);
    document.body.insertAdjacentHTML('beforeend', '<img src="x:" onerror="window.injectedRan=1">');
    const outside = await fetch('https://example.com/').then(
      () => 'sent',
      () => 'blocked',
    );
    await new Promise((done) => setTimeout(done, 300));
    return { ran: Boolean(window.injectedRan), outside };
  });
  assert.deepEqual(injected, { ran: false, outside: 'blocked' });
  assert.ok(violations.some((value) => value.startsWith('script-src')));
  assert.ok(violations.some((value) => value.startsWith('connect-src')));
  embedder = createServer((_request, response) =>
    response.setHeader('Content-Type', 'text/html').end(`<iframe src="${origin}/"></iframe>`),
  ).listen(0, '127.0.0.1');
  await once(embedder, 'listening');
  const outer = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await outer.goto(`http://127.0.0.1:${embedder.address().port}/`);
  await outer.waitForTimeout(1500);
  const inner = outer.frames()[1];
  const shown = inner ? await inner.locator('#auth-email').count() : 0;
  assert.equal(shown, 0, 'Another site cannot show Pantrack inside itself');
  assert.deepEqual(refused, [], 'No outside request was made');
  console.log(
    `PASS: security headers on the built site; ${visited.length} screens, no violations.`,
  );
} finally {
  await plain?.dispose();
  await browser?.close();
  embedder?.close();
  await simulator.dispose();
  rmSync(state, { recursive: true, force: true });
}
