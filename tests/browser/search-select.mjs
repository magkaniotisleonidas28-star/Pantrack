import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const bundle = await build({
  entryPoints: ['tests/browser/search-select-fixture.tsx'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  write: false,
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"' },
});
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  await context.route('**/*', (route) =>
    route.request().url() === 'http://127.0.0.1/'
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' })
      : route.abort('blockedbyclient'),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  const input = page.getByRole('combobox', { name: 'Clover item' });
  const options = page.getByRole('option');
  const saved = page.getByTestId('saved');

  // Typing part of a name narrows the list to matches.
  await input.fill('oat');
  assert.equal(await options.count(), 1);
  assert.match(await options.first().innerText(), /Iced Oat Latte/);
  // Searching by Clover item ID works too.
  await input.fill('b2muff');
  assert.equal(await options.count(), 1);
  assert.match(await options.first().innerText(), /Blueberry Muffin/);
  // No match shows the empty message and no choices.
  await input.fill('mocha');
  assert.equal(await options.count(), 0);
  await page.getByText('Nothing matches.').waitFor();

  // Choosing a match saves its id and shows its name.
  await input.fill('crois');
  await options.first().click();
  assert.equal(await saved.innerText(), 'C3CROISSANT01');
  assert.equal(await input.inputValue(), 'Butter Croissant');

  // Reopening with a choice made shows the whole list, not only the current choice.
  await input.click();
  await page.keyboard.press('ArrowDown');
  assert.equal(await options.count(), 3);
  await page.keyboard.press('Escape');

  // Clearing goes back to no choice.
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  assert.equal(await saved.innerText(), '');
  assert.equal((await page.evaluate(() => window.pickerFixture.changes)).at(-1), '');

  assert.deepEqual(errors, []);
  await context.close();
  console.log(
    'PASS: searchable picker narrows by name or ID, saves the id, reopens in full and clears.',
  );
} finally {
  await browser.close();
}
