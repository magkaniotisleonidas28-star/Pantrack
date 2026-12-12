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
    event('old0order1', 'superseded', { lastReason: 'newer_revision' }),
  ],
  details: {
    done0order1: {
      items: [
        {
          name: 'Latte',
          quantity: '2',
          status: 'taken',
          options: [{ name: 'Oat milk', status: 'taken' }],
        },
      ],
      used: [{ productId: 'milk', name: 'Whole milk', dimension: 'volume', minor: '250000000' }],
      unreadable: false,
    },
    held0order1: {
      items: [{ name: 'Clover item ZZZ', quantity: '1', status: 'waiting', options: [] }],
      used: [],
      unreadable: false,
    },
  },
  measurementSystem: 'metric',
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
      const query = new URL(route.request().url()).searchParams;
      if (query.get('view') !== 'history') return route.fulfill({ json: fixture });
      // Sales history: one page, then one older sale behind Show more.
      if (query.get('before'))
        return route.fulfill({
          json: {
            enabled: true,
            sales: [event('more0order1', 'applied', { lastReason: 'inventory_applied' })],
            nextBefore: null,
            today: null,
            measurementSystem: 'metric',
          },
        });
      return route.fulfill({
        json: {
          enabled: true,
          sales: fixture.events
            .filter((e) => e.state !== 'superseded')
            .map((e) => ({ ...e, detail: fixture.details[e.eventKey] })),
          nextBefore: 'cursor|1',
          today: { sales: 6, taken: 1, notTracked: 1, paused: 3 },
          measurementSystem: 'metric',
        },
      });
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
  // Recent sales in words: taken off stock, Not tracked only, dismissed.
  const recent = page.locator('.sales-list').first();
  await recent.locator('.status-badge').getByText('Taken off stock', { exact: true }).waitFor();
  // Sales are named by what was sold; a replaced copy is not listed.
  await recent.locator('strong').getByText('2 × Latte', { exact: true }).waitFor();
  assert.equal(await page.getByText(/changed in Clover|Replaced by a newer/).count(), 0);
  assert.equal(await recent.getByText('OLD0ORDER1').count(), 0, 'replaced copy hidden');
  const done = recent.locator('.sale-row', { hasText: '2 × Latte' });
  await done.getByText('Details', { exact: true }).click();
  await done.getByText('Oat milk').waitFor();
  await done.getByText(/Took off stock:/).waitFor();
  await done.getByText(/Whole milk 250 mL/).waitFor();
  await card('HELD0ORDER1').getByText('Clover item ZZZ').first().waitFor();
  assert.equal(await page.getByRole('button', { name: /Show all/ }).count(), 0, 'nothing more');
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

  // Sales history: today's counts, the same plain rows, and older sales behind Show more.
  await page.goto(origin + '/sales/history', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1, name: 'Sales history' }).waitFor();
  await page.getByText('Paused: An item isn’t linked to a recipe').waitFor();
  await page.getByText('6 sales · 1 taken off stock · 1 Not tracked only · 3 paused').waitFor();
  await page.locator('strong').getByText('2 × Latte', { exact: true }).waitFor();
  await shot('3-sales-history');
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.getByText('Clover order MORE0ORDER1').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Show more' }).count(), 0, 'all loaded');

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
