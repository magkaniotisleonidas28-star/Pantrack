// Uses the built site in a real browser to prove removing products from Stock (Products and
// Stock are one page): one product from its panel, the sample products, the Removed products
// list, restoring, and that New order skips removed products.
// Run `pnpm build` first. Pass --shots=<folder> to keep screenshots.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { builtSite } from './built-site-simulator.mjs';

const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const site = await builtSite(),
  { origin, refused } = site;
let browser;
try {
  browser = await site.launch();
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const shot = async (name, target = page) => {
    if (shots) await target.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  };
  // Products and Stock are one page (2026-12-07): the list is Stock, each product opens a panel.
  const rows = () =>
    page.locator('.stock-list-table tbody tr td:first-child strong').allTextContents();
  const panel = page.getByRole('dialog');
  const removedList = (target = page) => target.locator('details.stock-removed');

  await page.goto(origin + '/products', { waitUntil: 'networkidle' });
  await site.signIn(page);
  await page.getByLabel('Company name').fill('Removal check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.getByRole('heading', { level: 1, name: 'Stock' }).waitFor();
  await page.locator('.stock-list-table tbody tr').first().waitFor();
  assert.equal((await rows()).length, 12, 'A new café starts with 12 sample products');
  await page.getByText('12 sample products').waitFor();
  await shot('1-stock-with-samples');

  // Remove one product from its panel; "Keep" changes nothing.
  await page.getByRole('button', { name: 'Open Whole milk' }).click();
  await panel.getByRole('heading', { name: 'Whole milk' }).waitFor();
  await panel.getByRole('button', { name: 'Remove product' }).click();
  await panel.getByText('Remove Whole milk?', { exact: false }).waitFor();
  await shot('2-confirm-one');
  await panel.getByRole('button', { name: 'Keep' }).click();
  await panel.getByRole('button', { name: 'Remove product' }).click();
  await panel.getByRole('button', { name: 'Remove', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await page.getByText('Whole milk removed. You can restore it from Removed products.').waitFor();
  assert.ok(!(await rows()).includes('Whole milk'), 'Gone from the list');
  assert.equal((await rows()).length, 11);
  await removedList().getByText('Removed products (1)').waitFor();

  // It stays gone after a refresh, and New order does not offer it.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.stock-list-table tbody tr').first().waitFor();
  assert.ok(!(await rows()).includes('Whole milk'), 'Still removed after a refresh');
  await page.goto(origin + '/orders/new', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1, name: 'Create a new order' }).waitFor();
  await page.getByText('Oat milk · barista').first().waitFor();
  assert.equal(
    await page.locator('.order-layout').getByText('Whole milk', { exact: true }).count(),
    0,
    'Not orderable',
  );

  // Restore it from Removed products, at the bottom of Stock.
  await page.goto(origin + '/products', { waitUntil: 'networkidle' });
  await removedList().getByText('Removed products (1)').click();
  await shot('3-removed-list');
  await page.getByRole('button', { name: 'Restore Whole milk' }).click();
  await page.getByText('Whole milk restored.').waitFor();
  await page.locator('.stock-list-table').getByText('Whole milk', { exact: true }).waitFor();
  assert.equal(await removedList().count(), 0);

  // Remove all sample products at once.
  await page.getByRole('button', { name: 'Remove sample products' }).click();
  await shot('4-confirm-samples');
  await page.getByRole('button', { name: 'Remove all samples' }).click();
  await page.getByText('12 sample products removed.').waitFor();
  await page.getByText('Use Add product to add your first product.').waitFor();
  assert.equal(await page.getByText('Remove sample products').count(), 0, 'Note goes away');
  await removedList().getByText('Removed products (12)').waitFor();
  await shot('5-stock-empty');

  // Phone width: the removed list and its buttons fit without sideways scrolling.
  const phone = await (
    await browser.newContext({
      ignoreHTTPSErrors: true,
      storageState: await context.storageState(),
      viewport: { width: 390, height: 844 },
    })
  ).newPage();
  phone.on('pageerror', (error) => problems.push(error.message));
  await phone.goto(origin + '/products', { waitUntil: 'networkidle' });
  await removedList(phone).getByText('Removed products (12)').click();
  await phone.getByRole('button', { name: 'Restore Whole milk' }).waitFor();
  assert.ok(
    await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'No sideways scrolling on a phone',
  );
  await shot('6-phone-removed-list', phone);

  assert.deepEqual(problems, []);
  assert.deepEqual(refused, []);
  console.log('PASS: removing products on the built site: one, samples, restore, New order.');
} finally {
  await browser?.close();
  await site.close();
}
