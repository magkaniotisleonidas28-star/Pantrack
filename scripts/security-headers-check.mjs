// Runs the built Worker in Cloudflare's local simulator and uses it in a real browser, to prove
// the browser protections are sent and don't break the app. Run `pnpm build` first.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { request } from 'playwright-core';
import { builtSite } from './built-site-simulator.mjs';

const site = await builtSite(),
  { origin, refused } = site;
let browser, embedder, plain;
try {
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
  browser = await site.launch();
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
  await site.signIn(page);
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
  await site.close();
}
