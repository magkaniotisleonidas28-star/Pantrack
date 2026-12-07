// Uses the built site in a real browser with café accounts switched on (decision 0013, step S6):
// a café without PINs sets them up at its owner's sign-in and can't put it off, invitations are
// refused by the server, and the café's data is all there afterwards. `pnpm access:check` covers
// the same screens switched off. Run `pnpm build` first. Pass --shots=<folder> for screenshots.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { builtSite } from './built-site-simulator.mjs';

const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const site = await builtSite({ bindings: { PANTRACK_CAFE_ACCOUNTS: 'enabled' } }),
  { origin, database } = site;
let browser;
try {
  browser = await site.launch();
  const problems = [];
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(error.message));
  const shot = async (name) => {
    if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  };
  const api = (path, init) =>
    page.evaluate(
      async ([path, init]) => {
        const response = await fetch(path, init);
        return { status: response.status, body: await response.json() };
      },
      [path, init],
    );

  // --- A new café: made with the one account, then straight to its PINs, with no way past.
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await site.signIn(page);
  await page.getByLabel('Company name').fill('Switch check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.getByRole('heading', { name: 'Create the café PINs' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not now' }).count(), 0, 'Not skippable');
  await shot('1-new-cafe-pins');
  const { body: list } = await api('/api/companies');
  assert.equal(list.cafeAccounts, true);
  const companyId = list.companies[0].id;
  // The café's data before PINs: products and stock records, as an existing café has.
  const snapshot = async () => {
    const rows = await Promise.all(
      ['products', 'inventory', 'memberships', 'company_invitations'].map((table) =>
        database
          .prepare(
            `SELECT count(*) AS n FROM ${table} WHERE ${table === 'products' ? 'owner' : 'company_id'}=?`,
          )
          .bind(companyId)
          .first(),
      ),
    );
    return rows.map((row) => row.n);
  };
  const before = await snapshot();
  assert.ok(before[0] > 0, 'The café has products');

  // --- An existing café without PINs, at the next sign-in: still the PINs first.
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Create the café PINs' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not now' }).count(), 0);

  // --- Invitations are refused by the server, not just hidden.
  const refused = await api('/api/members', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'invite',
      companyId,
      email: 'someone@example.test',
      role: 'employee',
    }),
  });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /each café uses one account/);

  // --- Setting up the PINs and this laptop opens the café as before.
  await page.getByLabel('Manager PIN (4 to 8 digits)').fill('4826');
  await page.getByLabel('Manager PIN again').fill('4826');
  await page.getByLabel('Owner PIN (6 to 8 digits)').fill('739104');
  await page.getByLabel('Owner PIN again').fill('739104');
  await page.getByRole('button', { name: 'Save PINs' }).click();
  await page.getByRole('heading', { name: 'Where is Pantrack being used?' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not now' }).count(), 0);
  await page.getByRole('radio', { name: /My own phone or laptop/ }).click();
  await page.getByLabel('Name for this device').fill("Owner's laptop");
  await page.getByRole('button', { name: 'Set up this device' }).click();
  await page.locator('.device-level-name').first().waitFor();
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByRole('heading', { name: 'Enter a PIN' }).waitFor();
  for (const digit of '739104')
    await page.locator('.pin-pad-keys button', { hasText: new RegExp(`^${digit}$`) }).click();
  await page.getByRole('button', { name: 'Unlock', exact: true }).last().click();
  await page.locator('.device-level[data-level="owner"]').waitFor();
  await shot('2-cafe-after-setup');

  // Members & ownership isn't offered on a café device (since S3); the members and any
  // invitations stay in the database, which the comparison below checks.

  // --- Nothing was lost: the same products, stock, members and invitations.
  assert.deepEqual(await snapshot(), before, 'No data lost');
  assert.deepEqual(problems, [], 'No page errors');
  console.log(
    'PASS: café accounts switched on: PINs first for new and existing cafés, invitations refused, no data lost.',
  );
} finally {
  await browser?.close();
  await site.close();
}
