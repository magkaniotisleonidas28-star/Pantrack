// Uses the built site in a real browser to prove page addresses: refresh, back and forward, links,
// signing in, and unfinished entries. Run `pnpm build` first.
import assert from 'node:assert/strict';
import { request } from 'playwright-core';
import { builtSite } from './built-site-simulator.mjs';

const site = await builtSite(),
  { origin, refused } = site;
let browser, plain;
try {
  plain = await request.newContext({ ignoreHTTPSErrors: true });
  for (const [path, status] of [
    ['/', 200],
    ['/inventory', 200],
    ['/inventory/recipes', 200],
    ['/payment-methods', 200],
    ['/auth', 200],
    ['/invite', 200],
    ['/inventory/nope', 404],
    ['/inventory/stock', 404],
    ['/nope', 404],
    ['/nope/inventory', 404],
    ['/api/nope', 404],
    ['/favicon.svg', 200],
  ])
    assert.equal((await plain.get(origin + path)).status(), status, path);

  browser = await site.launch();
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  let loads = 0;
  page.on('load', () => loads++);
  const at = async (path, heading) => {
    await page.waitForURL((url) => url.pathname === path, { timeout: 8000 });
    await page.getByRole('heading', { level: 1, name: heading }).first().waitFor();
  };
  const menu = (name) =>
    page
      .locator(`button.sidebar-main-item[aria-label="${name}"]`)
      .first()
      .evaluate((b) => b.click());
  const section = (name) =>
    page
      .locator('.sidebar-subsections button', { hasText: name })
      .first()
      .evaluate((b) => b.click());

  // Signed out on a page's own address: signing in comes back to it.
  await page.goto(origin + '/products', { waitUntil: 'networkidle' });
  await site.signIn(page);
  await page.getByLabel('Company name').fill('Address check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  // Products and Stock are one page: the old Products address opens Stock.
  await at('/products', 'Stock');

  // Menu, sub-pages and the browser title.
  await menu('Home');
  await at('/', /^Good /);
  await menu('Inventory');
  await at('/inventory', 'Stock');
  await section('Recipes');
  await at('/inventory/recipes', 'Recipes');
  assert.equal(await page.title(), 'Inventory / Recipes | Pantrack');
  await section('Usage');
  await at('/inventory/usage', 'Usage');
  // Grouped by job, nothing "coming soon"; Products is part of Stock. What to buy is the
  // Suggested list on New order (2026-12-10): out of the menu, and its old address opens New order.
  assert.equal(
    await page.locator('.sidebar-subsections button', { hasText: 'Products' }).count(),
    0,
    'No separate Products page',
  );
  assert.equal(
    await page.locator('.sidebar-subsections button', { hasText: 'What to buy' }).count(),
    0,
    'Not under Inventory either',
  );
  const groups = await page
    .locator('.sidebar-navigation')
    .first()
    .evaluate((nav) =>
      [...nav.querySelectorAll('.sidebar-group')].map((group) => [
        group.querySelector('.sidebar-group-heading')?.textContent ?? '',
        group.querySelector('.sidebar-main-item')?.getAttribute('aria-label'),
      ]),
    );
  const order = groups.map(([, name]) => name);
  for (const [before, after] of [
    ['Inventory', 'New order'],
    ['New order', 'Order history'],
  ])
    assert.ok(order.indexOf(before) < order.indexOf(after), `${before} before ${after}`);
  assert.ok(!order.includes('What to buy'), 'What to buy is part of New order now');
  assert.equal(groups.find(([, name]) => name === 'New order')[0], 'Buying');
  assert.ok(!order.includes('Product catalog'), 'Product catalog is under Inventory now');
  assert.ok(!order.includes('Payment methods'), 'Hidden until card setup works');
  await menu('Sales');
  await at('/sales', 'Record sales');
  assert.equal(
    await page.locator('.sidebar-subsections button', { hasText: 'Insights' }).count(),
    0,
  );
  assert.equal(await page.locator('.soon-badge:visible').count(), 0, 'No "Soon" in the menu');
  // Inventory reopens its last section (Usage); start again from Stock.
  await menu('Inventory');
  await section('Stock');
  await at('/inventory', 'Stock');
  await section('Usage');
  await at('/inventory/usage', 'Usage');
  await menu('New order');
  await at('/orders/new', 'Create a new order');

  // Back and forward, without the page starting again and without losing an unfinished order.
  await page.locator('main button:has(svg.lucide-plus):visible').first().click();
  await page.getByText('1 products across 1 suppliers').waitFor();
  loads = 0;
  await page.goBack();
  await at('/inventory/usage', 'Usage');
  await page.goBack();
  await at('/inventory', 'Stock');
  await page.goForward();
  await at('/inventory/usage', 'Usage');
  await page.goForward();
  await at('/orders/new', 'Create a new order');
  await page.getByText('1 products across 1 suppliers').waitFor();
  // An open review closes with the page it belongs to.
  await page.getByRole('button', { name: 'Review order' }).first().click();
  await page.getByRole('dialog').waitFor();
  await page.goBack();
  await at('/inventory/usage', 'Usage');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(loads, 0, 'Nothing was loaded again');
  // Pressing the same item twice adds nothing to go back through.
  const before = await page.evaluate(() => history.length);
  await menu('Inventory');
  await menu('Inventory');
  assert.equal(await page.evaluate(() => history.length), before);

  // Every page opens from its address and survives a refresh.
  page.on('dialog', (dialog) => void dialog.accept());
  for (const [path, heading] of [
    ['/', /^Good /],
    ['/orders/new', 'Create a new order'],
    ['/inventory', 'Stock'],
    ['/inventory/recipes', 'Recipes'],
    ['/inventory/usage', 'Usage'],
    ['/inventory/activity', 'Count history'],
    ['/sales', 'Record sales'],
    ['/sales/history', 'Sales history'],
    ['/sales/insights', 'Insights'],
    ['/waste', 'Waste'],
    ['/waste/item-setup', /./],
    ['/waste/review', /./],
    ['/products', 'Stock'],
    ['/orders', 'Order history'],
    ['/purchase-orders', 'Purchase orders'],
    ['/suppliers', 'Suppliers'],
    ['/payment-methods', 'Payment methods'],
    ['/setup', 'Setup & register'],
  ]) {
    await page.goto(origin + path, { waitUntil: 'load' });
    await at(path, heading);
    await page.reload({ waitUntil: 'load' });
    await at(path, heading);
  }
  // Going back over a page that loaded separately still works.
  await page.goBack();
  await at('/payment-methods', 'Payment methods');
  // A What to buy bookmark opens New order, where the suggestions are now, without leaving the
  // old address to go back to.
  await page.goto(origin + '/inventory/purchasing-plan', { waitUntil: 'load' });
  await at('/orders/new', 'Create a new order');
  assert.equal(await page.title(), 'New order | Pantrack');
  await page.goBack();
  await at('/payment-methods', 'Payment methods');

  // Returning from Clover and Stripe opens the right page and keeps what it needs to read.
  const { companies } = await page.evaluate(async () => (await fetch('/api/companies')).json());
  const company = companies[0].id;
  await page.goto(`${origin}/?company=${company}&clover=failed&reason=denied`, {
    waitUntil: 'load',
  });
  await at('/setup', 'Setup & register');
  assert.match(page.url(), /clover=failed/);
  await menu('Order history');
  await at('/orders', 'Order history');
  assert.equal(new URL(page.url()).search, '?company=' + company, 'Only the café is carried on');

  // The address's café follows a switch, so refreshing keeps it.
  await page.locator('.company-menu-trigger').click();
  await page.getByRole('menuitem', { name: 'New company' }).click();
  await page.getByLabel('Company name').fill('Second address café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.locator('.company-menu-trigger', { hasText: 'Second address café' }).waitFor();
  assert.ok(!page.url().includes(company));
  await page.reload({ waitUntil: 'load' });
  await page.locator('.company-menu-trigger', { hasText: 'Second address café' }).waitFor();

  // A manager at an owner's address is told, and can get out. The server still refuses the data.
  await site.database
    .prepare('INSERT INTO memberships(user_id,company_id,role) VALUES (?,?,?)')
    .bind('22222222-2222-4222-8222-222222222222', company, 'owner')
    .run();
  await site.database
    .prepare("UPDATE memberships SET role='manager' WHERE user_id=? AND company_id=?")
    .bind(site.person.id, company)
    .run();
  for (const path of ['/payment-methods', '/setup', '/spending-limits', '/weekly-drafts']) {
    await page.goto(`${origin}${path}?company=${company}`, { waitUntil: 'load' });
    await at(path, 'This page isn’t available');
    assert.equal(await page.getByText('Add card').count(), 0);
  }
  await page.getByRole('button', { name: 'Go to Home' }).click();
  await at('/', /^Good /);
  await page.goto(`${origin}/suppliers/schedule?company=${company}`, { waitUntil: 'load' });
  await at('/suppliers', 'Suppliers');

  // Phone: the tab bar and menu use the same addresses.
  const phone = await (
    await browser.newContext({
      ignoreHTTPSErrors: true,
      storageState: await context.storageState(),
      viewport: { width: 390, height: 844 },
    })
  ).newPage();
  await phone.goto(origin + '/sales', { waitUntil: 'load' });
  await phone.locator('.bottom-tab-bar button', { hasText: 'Stock' }).click();
  await phone.waitForURL((url) => url.pathname === '/inventory');
  await phone.goBack();
  await phone.waitForURL((url) => url.pathname === '/sales');
  await phone.getByRole('heading', { level: 1, name: 'Record sales' }).waitFor();

  assert.deepEqual(problems, []);
  assert.deepEqual(refused, []);
  console.log('PASS: page addresses on the built site: refresh, back, forward, links and sign-in.');
} finally {
  await plain?.dispose();
  await browser?.close();
  await site.close();
}
