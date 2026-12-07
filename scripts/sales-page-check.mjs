// Uses the built site in a real browser to check the Sales page (Sales and menu cleanup): what
// needs a manager comes first, every sale reads in plain words with no internal codes, each
// action sends the same request as before, and entering sales by hand sits behind a button.
// The sales list is a fixed example of each kind; the server's sales handling is unchanged.
// Run `pnpm build` first. Pass --shots=<folder> to keep screenshots.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { builtSite } from './built-site-simulator.mjs';

const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });
const site = await builtSite(),
  { origin } = site;
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const event = (key, state, extra = {}) => ({
  eventKey: key,
  state,
  sourceKind: 'native',
  provider: 'clover',
  externalReference: key.toUpperCase(),
  eventType: 'sale',
  occurredAt: ago(30),
  receivedAt: ago(29),
  timeQuality: 'provider',
  revision: 1,
  lastReason: null,
  leaseExpiresAt: null,
  ...extra,
});
const fixture = {
  enabled: true,
  events: [
    event('held0order1', 'held', { lastReason: 'unknown_item' }),
    event('held0time02', 'held', {
      sourceKind: 'manual',
      provider: 'manual',
      externalReference: 'Monday market',
      lastReason: 'ambiguous_occurrence_time',
    }),
    event('stuck0order', 'failed', { lastReason: 'interrupted' }),
    event('done0order1', 'applied', { lastReason: 'inventory_applied', revision: 2 }),
    event('gift0order1', 'applied', { lastReason: 'not_tracked_noop' }),
    event('gone0order1', 'dismissed', { lastReason: 'conflict_dismissed' }),
  ],
  conflicts: [
    {
      conflictId: 'c1',
      eventKey: 'done0order1',
      receivedAt: ago(20),
      reason: 'identity_conflict',
      resolved: false,
    },
  ],
  corrections: [
    {
      correctionId: 'k1',
      eventKey: 'done0order1',
      status: 'pending',
      reason: 'Refunded latte',
      items: [
        {
          productId: 'sample-0',
          dimension: 'volume',
          suggestedMinor: '250000000',
          approvedMinor: '250000000',
        },
      ],
    },
  ],
};
let browser;
try {
  browser = await site.launch();
  const problems = [];
  const open = async (width, height) => {
    const page = await (
      await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width, height } })
    ).newPage();
    page.on('pageerror', (error) => problems.push(error.message));
    return page;
  };
  const page = await open(1440, 900);
  const shot = async (name, target = page) => {
    if (shots) await target.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  };
  const sent = [];
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await site.signIn(page);
  await page.getByLabel('Company name').fill('Sales check café');
  await page.getByRole('button', { name: 'Create company' }).last().click();
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  const storage = await page.context().storageState();
  const fake = async (target) =>
    target.route('**/api/sales/events**', async (route) => {
      if (route.request().method() === 'POST') {
        sent.push(JSON.parse(route.request().postData()));
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ json: fixture });
    });
  await fake(page);
  await page.goto(origin + '/sales', { waitUntil: 'networkidle' });
  const attention = page.locator('.sales-attention');
  await page.getByRole('heading', { name: 'Needs your attention' }).waitFor();
  await attention.getByText('An item isn’t linked to a recipe').waitFor();
  await shot('1-sales-attention');

  // Five things need a manager: two paused sales, one that stopped, a duplicate and a correction.
  assert.equal(await attention.locator('.sales-attention-item').count(), 5);
  const card = (text) => attention.locator('.sales-attention-item', { hasText: text });
  await card('Clover order HELD0ORDER1').getByText('An item isn’t linked to a recipe').waitFor();
  await card('Clover order HELD0ORDER1')
    .getByText(/mark it Not tracked/)
    .waitFor();
  await card('Monday market')
    .getByText(/By hand ·/)
    .waitFor();
  await card('Monday market').getByText('When it was sold needs confirming').waitFor();
  await card('Clover order STUCK0ORDER').getByText('Stopped part way').waitFor();
  await card('Arrived twice').getByText('Clover order DONE0ORDER1').waitFor();
  await card('Put back on stock')
    .getByText(/Refunded latte\. Check the amounts/)
    .waitFor();
  // Try again only where it can help: not for a sale whose time needs confirming.
  assert.equal(await card('HELD0ORDER1').getByRole('button', { name: 'Try again' }).count(), 1);
  assert.equal(await card('Monday market').getByRole('button', { name: 'Try again' }).count(), 0);
  // The correction names the product and shows millilitres, not internal amounts.
  await attention.getByText('Whole milk').waitFor();
  assert.equal(await attention.locator('.sales-correction input').inputValue(), '250');
  await attention.getByText('Suggested 250 mL').waitFor();
  // Recent sales in words: taken off stock, changed in Clover, Not tracked only, dismissed.
  const recent = page.locator('.sales-list').first();
  await recent.getByText('Taken off stock', { exact: true }).waitFor();
  await recent.getByText(/changed in Clover/).waitFor();
  await recent.getByText('Nothing to take: only Not tracked items').waitFor();
  await recent.getByText('Dismissed: nothing taken').waitFor();
  // Sales waiting above aren't repeated under Recent sales.
  assert.equal(await recent.getByText('HELD0ORDER1').count(), 0, 'Not listed twice');
  assert.equal(await recent.getByText('Monday market').count(), 0);
  // No internal codes or technical words anywhere on the page.
  const text = await page.locator('main').innerText();
  for (const word of [
    /\b[a-z]+_[a-z_]+\b/,
    /revision \d/i,
    /Unique reference/,
    /occurrence/i,
    /exact inventory/i,
    /atomically/,
    /Replay/,
  ])
    assert.doesNotMatch(text, word, String(word));

  await recent.getByRole('button', { name: 'Correct stock' }).first().waitFor();
  // Each button sends the same request as before, with a review note.
  await attention
    .locator('.sales-attention-item', { hasText: 'HELD0ORDER1' })
    .getByRole('button', { name: 'Try again' })
    .click();
  await page.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
  await attention
    .locator('.sales-attention-item', { hasText: 'STUCK0ORDER' })
    .getByRole('button', { name: 'Check' })
    .click();
  await attention
    .locator('.sales-attention-item', { hasText: 'Monday market' })
    .getByRole('button', { name: 'Dismiss' })
    .click();
  await attention.locator('.sales-correction input').fill('125.5');
  await attention.getByRole('button', { name: 'Confirm correction' }).click();
  await page.waitForFunction(() => true);
  for (let i = 0; i < 50 && sent.length < 4; i++) await page.waitForTimeout(100);
  assert.deepEqual(
    sent.map(({ action, eventKey, correctionId, items, reason }) => ({
      action,
      eventKey,
      correctionId,
      items,
      reason,
    })),
    [
      { action: 'replay', eventKey: 'held0order1', reason: 'Reviewed by manager' },
      { action: 'recover', eventKey: 'stuck0order', reason: 'Reviewed by manager' },
      { action: 'dismiss', eventKey: 'held0time02', reason: 'Reviewed by manager' },
      {
        action: 'applyCorrection',
        correctionId: 'k1',
        items: [{ productId: 'sample-0', minor: '125500000' }],
        reason: 'Reviewed by manager',
      },
    ].map((x) => ({ eventKey: undefined, correctionId: undefined, items: undefined, ...x })),
  );

  // Entering sales by hand is behind a button, in plain words.
  assert.equal(await page.getByLabel('A name for these sales').count(), 0, 'Hidden at first');
  await page.getByRole('button', { name: 'Enter sales by hand' }).click();
  await page.getByLabel('A name for these sales').waitFor();
  await page.getByLabel('When they were sold').waitFor();
  await page.getByRole('button', { name: 'Add an item' }).waitFor();
  await shot('2-sales-by-hand');
  await page.getByRole('button', { name: 'Cancel' }).click();

  // The owner can take a dismissed sale off stock after all, from a closed section.
  await page.getByText('Dismissed sales (1)').click();
  await page.getByRole('button', { name: 'Take off stock' }).waitFor();

  // Sales history uses the same plain rows.
  await page.goto(origin + '/sales/history', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1, name: 'Sales history' }).waitFor();
  await page.getByText('Paused: An item isn’t linked to a recipe').waitFor();
  await shot('3-sales-history');

  // On a phone nothing sticks out sideways.
  const phone = await open(390, 844);
  await phone.context().addCookies(storage.cookies);
  await fake(phone);
  await phone.goto(origin + '/sales', { waitUntil: 'networkidle' });
  await phone.getByRole('heading', { name: 'Needs your attention' }).waitFor();
  const wide = await phone.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth
      ? []
      : [...document.querySelectorAll('body *')]
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`),
  );
  assert.deepEqual(wide, [], 'No sideways scrolling on a phone');
  await shot('4-sales-phone', phone);
  assert.deepEqual(problems, [], 'No page errors');
  console.log(
    'PASS: Sales page: attention first, plain words with no codes, same requests, hand entry behind a button.',
  );
} finally {
  await browser?.close();
  await site.close();
}
