// Uses the built site in a real browser to prove removing products: one product, the sample
// products, the Removed products list, restoring, and that New order skips removed products.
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
  const rows = () => page.locator('.catalog-product-row h2').allTextContents();
  const dialog = page.getByRole('alertdialog');

  await page.goto(origin + '/products', { waitUntil: 'networkidle' });
  await site.signIn(page);
  await page.getByLabel('Company name').fill('Removal check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.getByRole('heading', { level: 1, name: 'Product catalog' }).waitFor();
  await page.locator('.catalog-product-row').first().waitFor();
  assert.equal((await rows()).length, 12, 'A new café starts with 12 sample products');
  await page.getByText('12 sample products').waitFor();
  await shot('1-catalog-with-samples');

  // Remove one product; "Keep" changes nothing.
  await page.getByRole('button', { name: 'Remove Whole milk' }).click();
  await dialog.getByRole('heading', { name: 'Remove Whole milk?' }).waitFor();
  await shot('2-confirm-one');
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok((await rows()).includes('Whole milk'));
  await page.getByRole('button', { name: 'Remove Whole milk' }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('Whole milk removed. You can restore it from Removed products.').waitFor();
  assert.ok(!(await rows()).includes('Whole milk'), 'Gone from the list');
  assert.equal((await rows()).length, 11);
  await page.getByRole('heading', { name: 'Removed products (1)' }).waitFor();

  // It stays gone after a refresh, and New order does not offer it.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.catalog-product-row').first().waitFor();
  assert.ok(!(await rows()).includes('Whole milk'), 'Still removed after a refresh');
  await page.goto(origin + '/orders/new', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1, name: 'Create a new order' }).waitFor();
  await page.getByText('Oat milk · barista').first().waitFor();
  assert.equal(await page.getByText('Whole milk', { exact: true }).count(), 0, 'Not orderable');

  // Restore it from Removed products.
  await page.goto(origin + '/products', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Show' }).click();
  await shot('3-removed-list');
  await page.getByRole('button', { name: 'Restore Whole milk' }).click();
  await page.getByText('Whole milk restored.').waitFor();
  assert.ok((await rows()).includes('Whole milk'), 'Back in the list');
  assert.equal(await page.getByRole('heading', { name: /Removed products/ }).count(), 0);

  // Remove all sample products at once.
  await page.getByRole('button', { name: 'Remove sample products' }).click();
  await dialog.getByRole('heading', { name: 'Remove 12 sample products?' }).waitFor();
  await shot('4-confirm-samples');
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('12 sample products removed.').waitFor();
  await page.getByRole('heading', { name: 'Your catalog starts here' }).waitFor();
  assert.equal(await page.getByText('Remove sample products').count(), 0, 'Note goes away');
  await page.getByRole('heading', { name: 'Removed products (12)' }).waitFor();
  await shot('5-catalog-empty');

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
  await phone.getByRole('button', { name: 'Show' }).click();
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
