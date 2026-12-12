// Clover allows each token 16 new requests a second and 5 at once, and a
// retry before its `retry-after` wait is over makes the wait longer
// (docs.clover.com, API usage and rate limits). On the pilot (2026-12-11) the
// owner's "Check recent paid orders" kept showing "Clover is busy". Pantrack
// now waits out a short "slow down" reply once, spaces its requests, and says
// how long Clover asked it to wait. fetch is mocked; no Clover contact.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime', { recursive: true });
globalThis.testEnv = { CLOVER_ENVIRONMENT: 'sandbox' };
const plugin = {
  name: 'mocks',
  setup(b) {
    b.onResolve({ filter: /chatgpt-auth|^@\/db\/raw$|^cloudflare:workers$/ }, (args) => ({
      path: args.path,
      namespace: 'mock',
    }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({
      contents: args.path.includes('chatgpt-auth')
        ? 'export async function getChatGPTUser(){return null}'
        : args.path === 'cloudflare:workers'
          ? 'export const env=globalThis.testEnv'
          : 'export function database(){throw new Error("no database in this test")}',
    }));
  },
};
await build({
  entryPoints: ['src/lib/clover.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/clover-rate-limit.mjs',
  plugins: [plugin],
});
const {
  cloverJson,
  cloverRetryAfter,
  CloverHttpError,
  CLOVER_REQUEST_GAP_MS,
  CLOVER_RETRY_WAIT_LIMIT_SECONDS,
} = await import('../.sites-runtime/clover-rate-limit.mjs');

assert.ok(1000 / CLOVER_REQUEST_GAP_MS < 16, 'requests stay under 16 a second');
assert.equal(cloverRetryAfter('21'), 21);
assert.equal(cloverRetryAfter(' 3 '), 3);
for (const bad of [null, '', 'soon', '-1', '1.5', 'Wed, 21 Oct 2026 07:28:00 GMT'])
  assert.equal(cloverRetryAfter(bad), null, String(bad));

let replies = [],
  calls = [];
globalThis.fetch = async (url, init) => {
  calls.push({ at: Date.now(), url: String(url), method: init?.method ?? 'GET' });
  const next = replies.shift();
  return typeof next === 'function' ? next() : next;
};
const busy = (seconds) =>
  new Response('{"message":"Too many requests"}', {
    status: 429,
    headers: seconds === undefined ? {} : { 'retry-after': String(seconds) },
  });
const ok = (body = { id: 'merchant' }) => Response.json(body);
const slept = [];
const sleep = async (ms) => {
  slept.push(ms);
  await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 5)));
};
const run = async (list) => {
  replies = list;
  calls = [];
  slept.length = 0;
  return cloverJson('https://api.clover.test/v3/merchants/m', {}, { sleep });
};

// A short wait is waited out once, then the request succeeds.
assert.deepEqual(await run([busy(2), ok()]), { id: 'merchant' });
assert.equal(calls.length, 2);
assert.ok(slept.includes(2000), 'waits the 2 seconds Clover asked for');

// No retry-after (a per-second limit): wait a second, try once more.
assert.deepEqual(await run([busy(), ok()]), { id: 'merchant' });
assert.ok(slept.includes(1000));

// Still refused after the one retry: say how long Clover asks for.
await assert.rejects(
  () => run([busy(1), busy(21)]),
  (e) =>
    e instanceof CloverHttpError &&
    e.status === 429 &&
    e.retryAfter === 21 &&
    e.message === 'Clover asked Pantrack to wait 21 seconds. Try again after that.',
);
assert.equal(calls.length, 2, 'never more than one retry');

// A long wait is not waited out inside the request, and is not retried early.
await assert.rejects(
  () => run([busy(CLOVER_RETRY_WAIT_LIMIT_SECONDS + 1), ok()]),
  (e) => e.retryAfter === CLOVER_RETRY_WAIT_LIMIT_SECONDS + 1 && /wait 11 seconds/.test(e.message),
);
assert.equal(calls.length, 1, 'a long wait makes no early retry');
assert.ok(!slept.some((ms) => ms >= 1000), 'and no long sleep');

// Without a usable wait time, the general busy message stays.
await assert.rejects(() => run([busy(), busy()]), /^Error: Clover is busy\. Wait a moment/);
await assert.rejects(() => run([busy('soon'), busy('soon')]), /Clover is busy\. Wait a moment/);

// Other replies keep their meaning and are not retried.
for (const [status, message] of [
  [401, /authorization expired/],
  [403, /permissions are missing/],
  [503, /could not complete/],
]) {
  await assert.rejects(() => run([new Response(null, { status }), ok()]), message);
  assert.equal(calls.length, 1, String(status));
}
// A redirect is still refused (the token must not follow it).
await assert.rejects(
  () => run([new Response(null, { status: 302, headers: { Location: 'https://evil.test/' } })]),
  /could not complete/,
);

// Timers that wake early or late (as Windows timers can) still leave the full gap.
await new Promise((resolve) => setTimeout(resolve, CLOVER_REQUEST_GAP_MS + 5));
replies = Array.from({ length: 8 }, () => ok());
calls = [];
let wakes = 0;
// In turn: 10 ms late, 25 ms early, on time; as uneven as Windows timers can be.
const early = (ms) =>
  new Promise((resolve) => setTimeout(resolve, [ms + 10, Math.max(0, ms - 25), ms][wakes++ % 3]));
for (let i = 0; i < 8; i++)
  await cloverJson('https://api.clover.test/v3/merchants/m/orders', {}, { sleep: early });
const earlyGaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
assert.ok(
  earlyGaps.every((gap) => gap >= CLOVER_REQUEST_GAP_MS - 2),
  `uneven timers still spaced: ${earlyGaps.join(', ')} ms`,
);
await new Promise((resolve) => setTimeout(resolve, CLOVER_REQUEST_GAP_MS + 5));

// Back-to-back requests in one Worker are spaced under Clover's per-second limit.
replies = Array.from({ length: 6 }, () => ok());
calls = [];
for (let i = 0; i < 6; i++) await cloverJson('https://api.clover.test/v3/merchants/m/orders');
const gaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
assert.ok(
  gaps.every((gap) => gap >= CLOVER_REQUEST_GAP_MS - 5),
  `requests spaced: ${gaps.join(', ')} ms`,
);

console.log(
  `PASS: Clover rate limits: short waits retried once, long waits reported with their seconds, others unchanged, requests ${CLOVER_REQUEST_GAP_MS} ms apart.`,
);
