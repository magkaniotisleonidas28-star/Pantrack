// Uses the built site in a real browser to prove the café account screens (decision 0013,
// step S3): setting up the café PINs and devices, the PIN pad, Lock, the idle lock, wrong-PIN
// pauses, and that someone who knows only the password can't reach the owner's pages.
// Run `pnpm build` first. Pass --shots=<folder> to keep screenshots.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';
import { builtSite } from './built-site-simulator.mjs';

const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const MANAGER = '4826',
  OWNER = '739104';
const site = await builtSite(),
  { origin, refused, emails, database } = site;
let browser;
try {
  browser = await site.launch();
  const problems = [];
  const open = async (width, height, mobile = false) => {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(error.message));
    return page;
  };
  const shot = async (page, name) => {
    if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  };
  // Names whatever sticks out, so a failure says where to look.
  const noSideways = async (page, what) => {
    const wide = await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
        ? []
        : [...document.querySelectorAll('body *')]
            .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
            .slice(0, 5)
            .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`),
    );
    assert.deepEqual(wide, [], `${what}: no sideways scrolling`);
  };
  const level = (page) => page.locator('.device-level-name').first();
  const typePin = async (page, pin) => {
    for (const digit of pin)
      await page.locator('.pin-pad-keys button', { hasText: new RegExp(`^${digit}$`) }).click();
    await page.getByRole('button', { name: 'Unlock', exact: true }).last().click();
  };

  // --- Laptop: the owner signs in with the password, makes the café, then sets up PINs.
  const laptop = await open(1440, 900);
  await laptop.goto(origin + '/', { waitUntil: 'networkidle' });
  await site.signIn(laptop);
  await laptop.getByLabel('Company name').fill('Access check café');
  await laptop.getByRole('button', { name: 'Create company' }).last().click();
  await laptop.getByRole('heading', { level: 1 }).first().waitFor();
  // Whole milk is kept in cartons and bought in cases of 12, with 40 on the shelf (S5a).
  const milkSetup = await laptop.evaluate(async () => {
    const { companies } = await (await fetch('/api/companies')).json();
    const companyId = companies[0].id;
    const { products } = await (await fetch('/api/workspace?companyId=' + companyId)).json();
    const response = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'configureExact',
        companyId,
        productId: products.find((p) => p.name === 'Whole milk').id,
        operationId: crypto.randomUUID(),
        stockUnit: { kind: 'curated', id: 'each' },
        purchaseUnitLabel: 'case',
        purchaseAmount: '12',
        openingAmount: '40',
        effectiveAt: new Date().toISOString(),
      }),
    });
    return response.status + ' ' + (await response.text()).slice(0, 200);
  });
  assert.match(milkSetup, /^200 /, 'Whole milk set up for counting');
  // New order shows what's on the shelf for products set up for stock (2026-12-07).
  await laptop.goto(origin + '/orders/new', { waitUntil: 'networkidle' });
  const orderMilk = laptop.locator('.order-group-rows li', { hasText: 'Whole milk' });
  const milkStock = await orderMilk.locator('.order-row-stock').textContent();
  assert.match(milkStock, /^In stock · .+ on hand$/, milkStock);
  assert.equal(
    await laptop
      .locator('.order-group-rows li', { hasText: 'Oat milk' })
      .locator('.order-row-stock')
      .count(),
    0,
    'Nothing shown for a product not set up',
  );
  // Cost and profit per menu item (costs, C3): one carton at $6, sold at a typed $8.00.
  const recipeSaved = await laptop.evaluate(async () => {
    const { companies } = await (await fetch('/api/companies')).json();
    const companyId = companies[0].id;
    const { products } = await (await fetch('/api/workspace?companyId=' + companyId)).json();
    const response = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'publishRecipeExact',
        companyId,
        operationId: crypto.randomUUID(),
        recipeId: crypto.randomUUID(),
        versionId: crypto.randomUUID(),
        name: 'Milk shot',
        expectedActiveVersionId: null,
        expectedModifiers: {},
        ingredients: [
          {
            productId: products.find((p) => p.name === 'Whole milk').id,
            amount: '1',
            unitId: 'each',
          },
        ],
        choices: [],
        modifiers: [],
      }),
    });
    return response.status + ' ' + (await response.text()).slice(0, 200);
  });
  assert.match(recipeSaved, /^200 /, 'Milk shot recipe saved');
  await laptop.goto(origin + '/inventory/recipes', { waitUntil: 'networkidle' });
  const milkShot = laptop.locator('details.compact-recipe', { hasText: 'Milk shot' });
  await milkShot.getByText('Costs $6.00 · no selling price yet').waitFor();
  await milkShot.locator('summary').first().click();
  await milkShot.getByRole('button', { name: 'Add a selling price' }).click();
  await milkShot.getByLabel('Selling price').fill('8');
  await milkShot.getByRole('button', { name: 'Save price' }).click();
  await milkShot.getByText('Costs $6.00 · sells $8.00 · 25% margin').waitFor();
  await milkShot.locator('.recipe-money').getByText('$2.00 · 25%').waitFor();

  // Home's Stock & waste box (costs, C2): 40 cartons at $6 (a $24 case of 4), no waste yet.
  await laptop.goto(origin + '/', { waitUntil: 'networkidle' });
  const stockAndWaste = laptop.locator('.home-money');
  await stockAndWaste.getByRole('heading', { name: 'Stock & waste' }).waitFor();
  await stockAndWaste.getByText('$240.00').waitFor();
  await stockAndWaste.getByText('$0.00').waitFor();
  // Alerts (R2b, decision 0015): none yet; a "We ran out" report shows until it is dismissed.
  const alertsBox = laptop.locator('.stock-alerts');
  await alertsBox.getByRole('heading', { name: 'Alerts' }).waitFor();
  await alertsBox.getByText('Nothing will run out soon.').waitFor();
  const reportMilk = (action, extra) =>
    laptop.evaluate(
      async ([action, extra]) => {
        const { companies } = await (await fetch('/api/companies')).json();
        const companyId = companies[0].id;
        const { products } = await (await fetch('/api/workspace?companyId=' + companyId)).json();
        const response = await fetch('/api/inventory/run-out', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            companyId,
            operationId: crypto.randomUUID(),
            ...(action === 'report'
              ? { productId: products.find((p) => p.name === 'Whole milk').id, note: '' }
              : extra),
          }),
        });
        return { status: response.status, body: await response.json() };
      },
      [action, extra],
    );
  const reported = await reportMilk('report');
  assert.equal(reported.status, 200, 'Run-out report saved');
  await laptop.reload({ waitUntil: 'networkidle' });
  const milkAlert = alertsBox.locator('li', { hasText: 'Whole milk' });
  await milkAlert.getByText('Ran out').waitFor();
  await milkAlert.getByRole('button', { name: 'Review' }).waitFor();
  await laptop
    .getByRole('button', { name: 'Home, 1 alert' })
    .first()
    .waitFor({ state: 'attached' });
  await shot(laptop, '0-laptop-home-alert');
  const dismissed = await reportMilk('dismiss', { reportId: reported.body.report.id });
  assert.equal(dismissed.status, 200, 'Run-out report dismissed');
  await laptop.reload({ waitUntil: 'networkidle' });
  await alertsBox.getByText('Nothing will run out soon.').waitFor();
  await laptop.goto(origin + '/devices', { waitUntil: 'networkidle' });
  await laptop.getByRole('heading', { name: 'Devices & PINs' }).waitFor();
  await shot(laptop, '1-laptop-devices-before');
  await laptop.getByRole('button', { name: 'Set up PINs' }).click();
  await laptop.getByRole('heading', { name: 'Create the café PINs' }).waitFor();
  // Café accounts are off here (step S6 switched back): PIN setup can still be put off.
  assert.equal(await laptop.getByRole('button', { name: 'Not now' }).count(), 1);
  await laptop.getByLabel('Manager PIN (4 to 8 digits)').fill('1234');
  await laptop.getByText('too easy to guess').waitFor();
  await laptop.getByLabel('Manager PIN (4 to 8 digits)').fill(MANAGER);
  await laptop.getByLabel('Manager PIN again').fill(MANAGER);
  await laptop.getByLabel('Owner PIN (6 to 8 digits)').fill(OWNER);
  await laptop.getByLabel('Owner PIN again').fill(OWNER);
  await shot(laptop, '2-laptop-pins');
  await laptop.getByRole('button', { name: 'Save PINs' }).click();
  await laptop.getByRole('heading', { name: 'Where is Pantrack being used?' }).waitFor();
  await laptop.getByRole('radio', { name: /My own phone or laptop/ }).click();
  await laptop.getByLabel('Name for this device').fill("Owner's laptop");
  await shot(laptop, '3-laptop-device-choice');
  await laptop.getByRole('button', { name: 'Set up this device' }).click();
  // Now a device: Staff until a PIN.
  await level(laptop).waitFor();
  assert.equal(await level(laptop).textContent(), 'Staff');
  await laptop.getByRole('button', { name: 'Unlock' }).click();
  await laptop.getByRole('heading', { name: 'Enter a PIN' }).waitFor();
  await shot(laptop, '4-laptop-pin-pad');
  await typePin(laptop, OWNER);
  await laptop.locator('.device-level[data-level="owner"]').waitFor();
  assert.equal(await level(laptop).textContent(), 'Owner');
  await laptop.goto(origin + '/devices', { waitUntil: 'networkidle' });
  await laptop.getByText("Owner's laptop").waitFor();
  await laptop.getByText('This device').waitFor();
  await laptop.getByRole('heading', { name: 'Change the Owner PIN' }).waitFor();
  await shot(laptop, '5-laptop-devices-owner');

  // The Owner-level device preselects its own zone and saves it without a password or a new session.
  await laptop.getByRole('button', { name: 'Stock summary', exact: true }).first().click();
  const summary = laptop.getByRole('region', { name: 'Stock summary', exact: true });
  await summary.getByText(site.person.email).waitFor();
  await summary.getByText('No checks yet').waitFor();
  const dailyEmail = summary.getByRole('switch', { name: 'Daily stock summary' });
  assert.equal(await dailyEmail.getAttribute('aria-checked'), 'false');
  assert.ok(await dailyEmail.isDisabled(), 'Opt-in requires a saved time zone');
  const zoneSelect = summary.getByRole('combobox', { name: 'Time zone', exact: true });
  assert.equal(
    await zoneSelect.inputValue(),
    await laptop.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    "This device's zone is preselected",
  );
  assert.equal(await summary.getByLabel('Current password').count(), 0, 'No password is asked');
  const deviceCookies = () =>
    laptop
      .context()
      .cookies()
      .then((cookies) =>
        cookies
          .filter((cookie) => cookie.name.includes('pantrack'))
          .map(({ name, value }) => ({ name, value })),
      );
  const sessionBeforeZone = await deviceCookies();
  await zoneSelect.selectOption('America/New_York');
  const [zoneSave] = await Promise.all([
    laptop.waitForResponse(
      (response) =>
        response.url().endsWith('/api/stock-summary') && response.request().method() === 'POST',
    ),
    summary.getByRole('button', { name: 'Save time zone' }).click(),
  ]);
  assert.equal(zoneSave.status(), 200, await zoneSave.text());
  await summary.getByRole('status').getByText('Café time zone saved.').waitFor();
  assert.deepEqual(await deviceCookies(), sessionBeforeZone, 'Owner device session is preserved');
  await dailyEmail.click();
  await summary.getByRole('status').getByText('Stock summary is on.').waitFor();
  assert.equal(await dailyEmail.getAttribute('aria-checked'), 'true');
  await dailyEmail.click();
  await summary.getByRole('status').getByText('Stock summary is off.', { exact: false }).waitFor();
  assert.equal(await dailyEmail.getAttribute('aria-checked'), 'false');
  await shot(laptop, '30-laptop-stock-summary');

  // --- Tablet: signing in with the password at a café with PINs leads straight to setup.
  const tablet = await open(820, 1180);
  await tablet.goto(origin + '/', { waitUntil: 'networkidle' });
  await site.signIn(tablet);
  await tablet.getByRole('heading', { name: 'Where is Pantrack being used?' }).waitFor();
  assert.equal(
    await tablet.getByRole('button', { name: 'Not now' }).count(),
    0,
    'Not skippable once there are PINs',
  );
  await tablet.getByRole('radio', { name: /Café tablet/ }).click();
  assert.equal(await tablet.getByLabel('Name for this device').inputValue(), 'Café tablet');
  await shot(tablet, '6-tablet-choice');
  await noSideways(tablet, 'tablet setup');
  await tablet.getByRole('button', { name: 'Set up this device' }).click();
  await level(tablet).waitFor();
  assert.equal(await level(tablet).textContent(), 'Staff');
  await shot(tablet, '7-tablet-staff');
  // Wrong PINs say how many tries are left.
  await tablet.getByRole('button', { name: 'Unlock' }).click();
  await typePin(tablet, '5937');
  await tablet.getByText('That PIN isn’t right. 4 tries left before a pause.').waitFor();
  await shot(tablet, '8-tablet-wrong-pin');
  await typePin(tablet, MANAGER);
  await tablet.locator('.device-level[data-level="manager"]').waitFor();
  assert.equal(await level(tablet).textContent(), 'Manager');
  await noSideways(tablet, 'tablet manager');
  // Alerts are read at Manager level; Staff are refused (decision 0015).
  const alertsStatus = () =>
    tablet.evaluate(async () => {
      const { companies } = await (await fetch('/api/companies')).json();
      return (await fetch('/api/inventory/alerts?companyId=' + companies[0].id)).status;
    });
  assert.equal(await alertsStatus(), 200, 'Manager level reads alerts');
  await shot(tablet, '9-tablet-manager');
  // Manager level doesn't have the owner's pages.
  await tablet.goto(origin + '/devices', { waitUntil: 'networkidle' });
  await tablet.getByRole('heading', { name: 'This page isn’t available' }).waitFor();
  // Lock returns it to Staff at once.
  await tablet.getByRole('button', { name: 'Lock' }).click();
  await tablet.locator('.device-level[data-level="staff"]').waitFor();
  assert.equal(await alertsStatus(), 403, 'Staff level is refused alerts');
  // The idle lock: 5 minutes unused on a tablet.
  await tablet.getByRole('button', { name: 'Unlock' }).click();
  await typePin(tablet, MANAGER);
  await tablet.locator('.device-level[data-level="manager"]').waitFor();
  await database
    .prepare("UPDATE cafe_devices SET level_active_at=? WHERE name='Café tablet'")
    .bind(Date.now() - 6 * 60_000)
    .run();
  await tablet.reload({ waitUntil: 'load' });
  await tablet.locator('.device-level[data-level="staff"]').waitFor();
  // Five wrong PINs pause this device.
  await tablet.getByRole('button', { name: 'Unlock' }).click();
  for (let i = 0; i < 5; i++) await typePin(tablet, '5937');
  await tablet.getByText(/Too many wrong PINs on this device\. Try again in 1 minute\./).waitFor();
  assert.ok(await tablet.locator('.pin-pad-keys button').first().isDisabled());
  await shot(tablet, '10-tablet-paused');

  // --- The owner is told about the pause.
  await laptop.goto(origin + '/', { waitUntil: 'networkidle' });
  await laptop.getByText(/Wrong PINs paused PIN entry once this week/).waitFor();
  await shot(laptop, '11-laptop-home-notice');

  // --- Staff names: the owner adds a name and can switch names off.
  await laptop.goto(origin + '/staff-names', { waitUntil: 'networkidle' });
  await laptop.getByRole('heading', { level: 1, name: 'Staff names' }).waitFor();
  await laptop.getByText('No names yet.').waitFor();
  await laptop.getByPlaceholder('Add a name, such as Maria').fill('Maria');
  await laptop.getByRole('button', { name: 'Add' }).click();
  await laptop.getByRole('button', { name: 'Remove Maria' }).waitFor();
  const askNames = laptop.getByRole('switch', { name: 'Ask staff for their name' });
  assert.equal(await askNames.getAttribute('aria-checked'), 'true');
  await askNames.click();
  await laptop.getByText(/Off: the tablet doesn’t ask/).waitFor();
  await askNames.click();
  await laptop.getByText(/On: the tablet asks/).waitFor();
  await shot(laptop, '16-laptop-staff-names');

  // --- The café tablet's staff screen: tiles, "Who's this?", and recipes and stock.
  await tablet.keyboard.press('Escape');
  await tablet.goto(origin + '/', { waitUntil: 'load' });
  await tablet.getByRole('heading', { name: 'What do you need to do?' }).waitFor();
  await tablet.getByText('You’ll be asked for your name as each task starts.').waitFor();
  await noSideways(tablet, 'tablet staff home');
  await shot(tablet, '17-tablet-staff-home');
  // We ran out asks who it is, and the tapped name goes with the report.
  await tablet.route('**/api/inventory/run-out?*', (route) =>
    route.fulfill({ json: { open: [], stocked: ['sample-0'] } }),
  );
  const tappedNames = [];
  tablet.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/inventory/run-out'))
      tappedNames.push(r.headers()['x-pantrack-staff-name'] ?? null);
  });
  await tablet.locator('.staff-tile', { hasText: 'We ran out' }).click();
  await tablet.getByRole('heading', { name: 'Who’s this?' }).waitFor();
  await shot(tablet, '18-tablet-who');
  await tablet.getByRole('button', { name: 'Maria' }).click();
  await tablet.getByRole('heading', { name: 'What ran out?' }).waitFor();
  // It opens in the space under the tiles, not as a pop-up, without the old explanation.
  assert.equal(await tablet.getByRole('dialog').count(), 0, 'No pop-up');
  const below = await tablet.evaluate(() => {
    const tiles = document.querySelector('.staff-tiles').getBoundingClientRect();
    const task = document.querySelector('.staff-task').getBoundingClientRect();
    return task.top >= tiles.bottom;
  });
  assert.ok(below, 'The task opens under the tiles');
  assert.equal(await tablet.getByText('Tell your manager something is gone').count(), 0);
  await shot(tablet, '18b-tablet-run-out-below');
  await tablet.getByText('Whole milk').click();
  await tablet.getByRole('button', { name: 'Report it' }).click();
  await tablet.waitForFunction(() => document.querySelector('.run-out-form [role]'));
  assert.equal(tappedNames.length, 1);
  assert.match(tappedNames[0], /^[0-9a-f-]{36}$/, 'The tapped name went with the report');
  await tablet.getByRole('button', { name: 'Close' }).click();
  assert.equal(await tablet.locator('.staff-task').count(), 0, 'Close ends the task');
  // Skip sends "skip"; and the next task asks again.
  await tablet.locator('.staff-tile', { hasText: 'We ran out' }).click();
  await tablet.getByRole('heading', { name: 'Who’s this?' }).waitFor();
  await tablet.getByRole('button', { name: 'Skip' }).click();
  await tablet.getByText('Whole milk').click();
  await tablet.getByRole('button', { name: 'Report it' }).click();
  await tablet.waitForFunction(() => document.querySelectorAll('.run-out-form [role]').length);
  assert.deepEqual(tappedNames.slice(1), ['skip']);
  // The form's own Cancel (Done after a saved report) closes the task too.
  await tablet
    .locator('.run-out-actions')
    .getByRole('button', { name: /Cancel|Done/ })
    .click();
  assert.equal(await tablet.locator('.staff-task').count(), 0);
  await tablet.unroute('**/api/inventory/run-out?*');
  // Record waste opens in the same place: asks who, then the waste list, with no side sheet.
  await tablet.locator('.staff-tile', { hasText: 'Record waste' }).click();
  await tablet.getByRole('heading', { name: 'Who’s this?' }).waitFor();
  await tablet.getByRole('button', { name: 'Skip' }).click();
  await tablet.getByRole('heading', { name: 'Record waste' }).waitFor();
  await tablet.locator('.staff-task .menu-waste-embedded').waitFor();
  assert.equal(await tablet.getByRole('dialog').count(), 0, 'No side sheet');
  await shot(tablet, '18c-tablet-waste-below');
  await tablet.getByRole('button', { name: 'Close' }).click();
  assert.equal(await tablet.locator('.staff-task').count(), 0);
  // On a device set to dark mode the staff screen keeps Pantrack's own colours: light
  // unless Pantrack's dark mode is chosen (it used to take the device's near-black).
  const darkDevice = await (
    await browser.newContext({
      ignoreHTTPSErrors: true,
      colorScheme: 'dark',
      storageState: await tablet.context().storageState(),
      viewport: { width: 820, height: 1180 },
    })
  ).newPage();
  darkDevice.on('pageerror', (error) => problems.push(error.message));
  await darkDevice.goto(origin + '/', { waitUntil: 'load' });
  await darkDevice.getByRole('heading', { name: 'What do you need to do?' }).waitFor();
  const colours = () =>
    darkDevice.evaluate(() => {
      const main = document.querySelector('main.staff-home');
      const style = getComputedStyle(main);
      const tile = main.querySelector('.staff-tile');
      return [
        style.backgroundColor,
        getComputedStyle(main.querySelector('h1')).color,
        getComputedStyle(tile).backgroundColor,
        getComputedStyle(tile.querySelector('strong')).color,
      ];
    });
  assert.deepEqual(
    await colours(),
    ['rgb(240, 242, 241)', 'rgb(23, 44, 38)', 'rgb(255, 255, 255)', 'rgb(23, 44, 38)'],
    'Pantrack light: light page, white tiles, dark text',
  );
  await shot(darkDevice, '21-dark-device-pantrack-light');
  await darkDevice.getByRole('button', { name: 'Switch to dark mode' }).click();
  assert.deepEqual(
    await colours(),
    ['rgb(11, 23, 17)', 'rgb(234, 243, 236)', 'rgb(29, 42, 35)', 'rgb(234, 243, 236)'],
    'Pantrack dark: dark page, dark-green tiles, light text',
  );
  // Buttons fade between colours, so wait for the Unlock button to settle.
  await darkDevice.waitForFunction(
    () => {
      const button = [...document.querySelectorAll('.staff-home button')].find(
        (b) => b.textContent === 'Unlock',
      );
      return getComputedStyle(button).backgroundColor === 'rgb(29, 42, 35)';
    },
    null,
    { timeout: 3000 },
  );
  const unlockButton = await darkDevice.evaluate(() => {
    const style = getComputedStyle(
      [...document.querySelectorAll('.staff-home button')].find((b) => b.textContent === 'Unlock'),
    );
    return [style.backgroundColor, style.color];
  });
  assert.deepEqual(unlockButton, ['rgb(29, 42, 35)', 'rgb(234, 243, 236)'], 'Readable Unlock');
  await shot(darkDevice, '22-dark-device-pantrack-dark');
  await darkDevice.getByRole('button', { name: 'Switch to light mode' }).click();
  await darkDevice.context().close();

  // Recipes and Stock, with no prices anywhere on the screen.
  await tablet.locator('.staff-tile', { hasText: 'Stock' }).click();
  await tablet.getByRole('heading', { level: 1, name: 'Stock' }).waitFor();
  await tablet.getByText('Whole milk').waitFor();
  assert.doesNotMatch(await tablet.locator('main').innerText(), /\$\d/, 'No prices shown');
  await tablet.getByLabel('Search stock').fill('oat');
  assert.equal(await tablet.locator('.staff-stock li').count(), 1);
  await shot(tablet, '19-tablet-stock');
  // Counting from the Stock list (S5a): "Who's this?" once, far-off counts ask first.
  await tablet.getByLabel('Search stock').fill('whole milk');
  const milkRow = tablet.locator('.staff-stock li', { hasText: 'Whole milk' });
  await milkRow.getByText('40 each').waitFor();
  const countNames = [];
  tablet.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/inventory'))
      countNames.push(r.headers()['x-pantrack-staff-name'] ?? null);
  });
  await tablet.getByRole('button', { name: 'Count Whole milk' }).click();
  await milkRow.getByRole('heading', { name: 'Who’s this?' }).waitFor();
  await shot(tablet, '23-tablet-count-who');
  await milkRow.getByRole('button', { name: 'Maria' }).click();
  await milkRow.getByLabel(/Full case/).fill('1');
  await milkRow.getByLabel('Loose each').fill('0');
  await noSideways(tablet, 'tablet count form');
  await shot(tablet, '24-tablet-count-form');
  await milkRow.getByRole('button', { name: 'Save count' }).click();
  // 40 expected, 12 counted: more than 25% and more than a case off.
  await milkRow.getByRole('heading', { name: 'Are you sure?' }).waitFor();
  await milkRow.getByText(/expected about 40 each, and this count says 12/).waitFor();
  await shot(tablet, '25-tablet-count-sure');
  await milkRow.getByRole('button', { name: 'Save anyway' }).click();
  await tablet.getByText('Whole milk saved.').waitFor();
  await milkRow.getByText('12 each').waitFor();
  // The next count isn't asked for a name again, and a close count saves straight away.
  await tablet.getByRole('button', { name: 'Count Whole milk' }).click();
  assert.equal(await milkRow.getByRole('heading', { name: 'Who’s this?' }).count(), 0);
  await milkRow.getByLabel(/Full case/).fill('1');
  await milkRow.getByLabel('Loose each').fill('2');
  // Stock changed meanwhile (a sale, say): the list reloads, the numbers stay, saving again works.
  let reloads = 0;
  tablet.on('request', (r) => {
    if (r.method() === 'GET' && r.url().includes('/api/inventory?')) reloads += 1;
  });
  await tablet.route(
    '**/api/inventory',
    (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 409,
            json: { error: 'Inventory changed. Refresh and retry.', code: 'concurrent_update' },
          })
        : route.fallback(),
    { times: 1 },
  );
  await milkRow.getByRole('button', { name: 'Save count' }).click();
  await milkRow.getByText('Stock changed while you were counting').waitFor();
  for (let i = 0; i < 50 && !reloads; i++) await tablet.waitForTimeout(100);
  assert.ok(reloads > 0, 'The stock list reloaded');
  assert.equal(await milkRow.getByLabel('Loose each').inputValue(), '2', 'Numbers kept');
  await milkRow.getByRole('button', { name: 'Save count' }).click();
  await milkRow.getByText('14 each').waitFor();
  await shot(tablet, '26-tablet-count-saved');
  assert.equal(countNames.length, 4, 'Asked, confirmed, refused as stale, then saved');
  assert.ok(
    countNames.every((n) => /^[0-9a-f-]{36}$/.test(n)),
    'Maria went with each count',
  );
  const counted = await database
    .prepare("SELECT kind,level,skipped FROM cafe_entry_names WHERE kind='count'")
    .all();
  assert.deepEqual(
    counted.results.map((r) => ({ ...r })),
    [
      { kind: 'count', level: 'staff', skipped: 0 },
      { kind: 'count', level: 'staff', skipped: 0 },
    ],
    'Both saved counts carry the name',
  );
  await tablet.getByRole('button', { name: 'Home' }).click();
  await tablet.locator('.staff-tile', { hasText: 'Recipes' }).click();
  await tablet.getByRole('heading', { level: 1, name: 'Recipes' }).waitFor();
  await tablet.getByRole('button', { name: 'Home' }).click();

  // --- The manager's Home flags the count saved after "Are you sure?" (S5b).
  await laptop.goto(origin + '/', { waitUntil: 'networkidle' });
  const flagsCard = laptop.locator('.count-flags');
  await flagsCard.getByText('Counted 12 each; Pantrack expected 40 each.').waitFor();
  await flagsCard.getByText(/^Maria/).waitFor();
  // The 14 counted after it replaced it, so it can only be kept here.
  await flagsCard.getByText('A later count replaced it.').waitFor();
  await noSideways(laptop, 'laptop home with counts to check');
  await shot(laptop, '27-laptop-counts-to-check');
  await flagsCard.getByRole('button', { name: 'Looks right' }).click();
  await flagsCard.waitFor({ state: 'detached' });
  // Undo the latest count from the count history: stock goes back to 12, both counts stay.
  await laptop.goto(origin + '/inventory/activity', { waitUntil: 'networkidle' });
  await laptop.getByRole('heading', { name: 'Physical-count history' }).waitFor();
  await laptop.getByRole('button', { name: 'Undo the count of Whole milk' }).click();
  await shot(laptop, '28-laptop-undo-confirm');
  await laptop.getByRole('button', { name: 'Yes, undo' }).click();
  await laptop.getByText('Undone', { exact: true }).waitFor();
  await laptop.getByText('Undoes the count of 14 each').waitFor();
  await shot(laptop, '29-laptop-count-undone');
  const milkNow = await database
    .prepare(
      "SELECT b.on_hand_minor FROM inventory_balances_exact b JOIN products p ON p.owner=b.company_id AND p.id=b.product_id WHERE json_extract(p.data,'$.name')='Whole milk'",
    )
    .first();
  assert.equal(milkNow.on_hand_minor, '12', 'Back to before the 14 count');
  const reviews = await database
    .prepare('SELECT flagged,status FROM inventory_count_reviews ORDER BY flagged DESC')
    .all();
  assert.deepEqual(
    reviews.results.map((r) => ({ ...r })),
    [
      { flagged: 1, status: 'kept' },
      { flagged: 0, status: 'undone' },
    ],
  );

  // --- A forgotten Owner PIN is reset through the café's email, not the password.
  await laptop.goto(origin + '/devices', { waitUntil: 'networkidle' });
  await laptop.getByRole('button', { name: 'Forgot the Owner PIN?' }).click();
  await laptop.getByText(/We emailed a link to o•••@example\.test/).waitFor();
  assert.deepEqual(emails, ['owner@example.test'], 'Sent to the café’s own email');
  await shot(laptop, '14-laptop-forgot-sent');
  // The email's link, opened in a new browser.
  const inbox = await open(1440, 900);
  await inbox.goto(origin + '/auth/callback?token_hash=local-check-pin-link&type=pin', {
    waitUntil: 'networkidle',
  });
  await inbox.getByRole('heading', { name: 'Reset the Owner PIN' }).waitFor();
  await inbox.getByRole('button', { name: 'Confirm and continue' }).click();
  await inbox.getByRole('heading', { name: 'Choose a new Owner PIN' }).waitFor();
  await inbox.getByLabel('New Owner PIN (6 to 8 digits)').fill(MANAGER + '00');
  await inbox.getByLabel('New Owner PIN again').fill('840215');
  await inbox.getByText('The two PINs don’t match.').waitFor();
  await inbox.getByLabel('New Owner PIN (6 to 8 digits)').fill('840215');
  await shot(inbox, '15-inbox-new-owner-pin');
  await inbox.getByRole('button', { name: 'Save new Owner PIN' }).click();
  await inbox.getByRole('heading', { name: 'Owner PIN changed' }).waitFor();
  await inbox.getByRole('button', { name: 'Continue' }).click();
  await inbox.getByRole('heading', { name: 'Where is Pantrack being used?' }).waitFor();
  // The laptop was open as Owner with the old PIN: it is back to Staff, and the new PIN works.
  await laptop.reload({ waitUntil: 'load' });
  await laptop.locator('.device-level[data-level="staff"]').waitFor();
  await laptop.getByRole('button', { name: 'Unlock' }).click();
  await typePin(laptop, OWNER);
  await laptop.getByText(/That PIN isn’t right/).waitFor();
  await typePin(laptop, '840215');
  await laptop.locator('.device-level[data-level="owner"]').waitFor();

  // --- Phone: someone who knows only the password.
  const phone = await open(390, 640, true);
  await phone.goto(origin + '/', { waitUntil: 'networkidle' });
  await site.signIn(phone);
  await phone.getByRole('heading', { name: 'Where is Pantrack being used?' }).waitFor();
  await noSideways(phone, 'phone setup');
  await shot(phone, '12-phone-choice');
  await phone.getByRole('radio', { name: /My own phone or laptop/ }).click();
  await phone.getByRole('button', { name: 'Set up this device' }).click();
  await level(phone).waitFor();
  assert.equal(await level(phone).textContent(), 'Staff', 'The password alone opens Staff');
  await phone.getByRole('heading', { name: 'What do you need to do?' }).waitFor();
  await noSideways(phone, 'phone staff home');
  await shot(phone, '20-phone-staff-home');
  await phone.getByRole('button', { name: 'Unlock' }).click();
  await phone.getByRole('heading', { name: 'Enter a PIN' }).waitFor();
  const inPhoneViewport = async (dialog, label) => {
    await dialog.waitFor();
    const bounds = await dialog.evaluate(async (element) => {
      await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
      const { top, bottom, left, right } = element.getBoundingClientRect();
      const { offsetTop, offsetLeft, height, width, scale } = window.visualViewport;
      const { maxHeight, position, translate } = getComputedStyle(element);
      return { top, bottom, left, right, offsetTop, offsetLeft, height, width, scale, maxHeight, position, translate };
    });
    assert.equal(
      bounds.top >= bounds.offsetTop - 1 &&
        bounds.bottom <= bounds.offsetTop + bounds.height + 1 &&
        bounds.left >= bounds.offsetLeft - 1 &&
        bounds.right <= bounds.offsetLeft + bounds.width + 1,
      true,
      `${label}: ${JSON.stringify(bounds)}`,
    );
  };
  await inPhoneViewport(phone.getByRole('dialog'), 'The PIN dialog fits a short phone');
  await noSideways(phone, 'phone PIN pad');
  await shot(phone, '13-phone-pin-pad');
  await phone.keyboard.press('Escape');
  await phone.goto(origin + '/devices', { waitUntil: 'load' });
  await level(phone).waitFor();
  assert.equal(await phone.getByRole('heading', { name: 'Change the Owner PIN' }).count(), 0);
  // The server agrees: changing the Owner PIN from here is refused.
  const refusedChange = await phone.evaluate(async () => {
    const companies = await (await fetch('/api/companies')).json();
    const response = await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'changePin',
        companyId: companies.companies[0].id,
        level: 'owner',
        pin: '840215',
        currentOwnerPin: '000000',
      }),
    });
    return response.status;
  });
  assert.equal(refusedChange, 403);

  const wasteAccess = await phone.evaluate(async () => {
    const { companies } = await (await fetch('/api/companies')).json();
    const companyId = companies[0].id;
    const url = '/api/waste/items?companyId=' + encodeURIComponent(companyId);
    const [own, anonymous, foreign, setup] = await Promise.all([
      fetch(url),
      fetch(url, { credentials: 'omit' }),
      fetch('/api/waste/items?companyId=' + crypto.randomUUID()),
      fetch('/api/waste/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId }),
      }),
    ]);
    const { items } = await own.json();
    const milk = items?.find((item) => item.name === 'Whole milk');
    return [own.status, milk?.ready, milk?.offered, anonymous.status, foreign.status, setup.status];
  });
  assert.deepEqual(wasteAccess, [200, true, false, 401, 403, 403]);

  await phone.getByRole('button', { name: 'Unlock' }).click();
  await typePin(phone, '840215');
  await phone.locator('.device-level[data-level="owner"]').waitFor();
  await phone.goto(origin + '/products', { waitUntil: 'networkidle' });
  await phone.getByRole('button', { name: 'Add product' }).click();
  const productForm = phone.getByRole('dialog', { name: 'Add product' });
  // Model a keyboard that shrinks the visual viewport without resizing the layout.
  await phone.evaluate(() => {
    const viewport = window.visualViewport;
    Object.defineProperty(viewport, 'height', { value: 320, configurable: true });
    viewport.dispatchEvent(new Event('resize'));
  });
  await inPhoneViewport(productForm, 'The product dialog stays above the keyboard');
  const nextProduct = productForm.getByRole('button', { name: 'Next: how much you have' });
  await nextProduct.scrollIntoViewIfNeeded();
  assert.equal(await nextProduct.evaluate((button) =>
    button.getBoundingClientRect().bottom <= window.visualViewport.height + 1), true);
  await phone.keyboard.press('Escape');
  await phone.goto(origin + '/inventory/recipes', { waitUntil: 'networkidle' });
  await phone.getByRole('button', { name: 'Add item', exact: true }).click();
  await phone.getByLabel('Item name').fill('Phone recipe');
  await noSideways(phone, 'phone recipe form');

  // Open the real renderer's email link signed out. The workspace must adopt the linked café
  // even though this account also owns the café it used for the earlier walkthrough.
  const linkedCafe = crypto.randomUUID();
  await database
    .prepare('INSERT INTO companies VALUES(?,?,?)')
    .bind(linkedCafe, 'Juniper Café', new Date().toISOString())
    .run();
  await database
    .prepare("INSERT INTO memberships VALUES(?,?,'owner')")
    .bind(site.person.id, linkedCafe)
    .run();
  const bundle = await build({
    entryPoints: ['src/lib/stock-summary-mail.ts'],
    bundle: true,
    format: 'esm',
    write: false,
  });
  const { renderStockSummary } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
  );
  const mail = renderStockSummary({
    from: 'stock-alerts@example.test',
    to: site.person.email,
    origin,
    companyId: linkedCafe,
    timeZone: 'America/New_York',
    names: new Map([['milk', 'Whole milk']]),
    view: { alerts: [{ productId: 'milk', kind: 'ran_out' }], notEnoughToSay: 0 },
  });
  const summaryInbox = await open(1440, 900);
  await summaryInbox.setContent(mail.html);
  await summaryInbox.getByRole('link', { name: 'Open Pantrack Home' }).click();
  await summaryInbox.waitForLoadState('networkidle');
  await summaryInbox.locator('#auth-email').waitFor();
  const [signedIn] = await Promise.all([
    summaryInbox.waitForResponse(
      (response) => response.url().endsWith('/api/auth') && response.request().method() === 'POST',
    ),
    site.signIn(summaryInbox),
  ]);
  assert.equal(signedIn.status(), 200, 'Sign in from the stock summary link');
  await summaryInbox.locator('.stock-alerts').getByRole('heading', { name: 'Alerts' }).waitFor();
  assert.equal(new URL(summaryInbox.url()).searchParams.get('company'), linkedCafe);
  await summaryInbox.locator('.company-menu-trigger', { hasText: 'Juniper Café' }).waitFor();
  await summaryInbox.context().close();

  assert.deepEqual(problems, []);
  assert.deepEqual(refused, []);
  console.log(
    'PASS: café account screens on the built site: setup, PIN pad, Lock, idle lock, pauses, and daily stock summary settings and email link.',
  );
} finally {
  await browser?.close();
  await site.close();
}
