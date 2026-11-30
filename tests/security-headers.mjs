// Browser protections on every answer (owner review, 2026-11-28). The built site is checked in a
// real browser by scripts/security-headers-check.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime', { recursive: true });
await build({
  entryPoints: ['src/lib/security-headers.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/security-headers.mjs',
});
const { contentSecurityPolicy, withSecurityHeaders } =
  await import('../.sites-runtime/security-headers.mjs');

const directive = (policy, name) =>
  policy.split('; ').find((part) => part.startsWith(name + ' ')) ?? '';
const policy = contentSecurityPolicy({ nonce: 'abc' });
assert.equal(directive(policy, 'script-src'), "script-src 'self' 'nonce-abc'");
for (const name of ['object-src', 'base-uri', 'frame-src', 'frame-ancestors'])
  assert.equal(directive(policy, name), name + " 'none'");
for (const name of ['default-src', 'connect-src', 'form-action'])
  assert.equal(directive(policy, name), name + " 'self'");
assert.doesNotMatch(policy, /https?:|\*/, 'No outside site is allowed');
const local = contentSecurityPolicy({ nonce: 'abc', development: true });
assert.match(directive(local, 'script-src'), /unsafe-inline/, 'Only the dev server may');
assert.equal(directive(local, 'frame-ancestors'), "frame-ancestors 'none'");

const sent = [];
const answer = (response) => (request) => {
  sent.push(request);
  return response;
};
const get = (url, response, init) => withSecurityHeaders(new Request(url, init), answer(response));

// A page: the nonce the app is given is the one the browser is told, and it changes every time.
let response = await get('https://cafe.test/', new Response('<p>', { status: 200 }));
let nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(response.headers.get('content-security-policy'))[1];
assert.equal(atob(nonce).length, 16);
assert.equal(
  sent.at(-1).headers.get('content-security-policy'),
  response.headers.get('content-security-policy'),
);
for (const [name, value] of [
  ['x-content-type-options', 'nosniff'],
  ['x-frame-options', 'DENY'],
  ['referrer-policy', 'no-referrer'],
  ['cross-origin-opener-policy', 'same-origin'],
  ['cross-origin-resource-policy', 'same-origin'],
  ['strict-transport-security', 'max-age=31536000'],
])
  assert.equal(response.headers.get(name), value, name);
assert.match(response.headers.get('permissions-policy'), /camera=\(\), microphone=\(\)/);
assert.equal(await response.text(), '<p>');
response = await get('https://cafe.test/', new Response('<p>'));
assert.ok(!response.headers.get('content-security-policy').includes(nonce));

// A caller can't choose the nonce.
response = await get('https://cafe.test/', new Response(''), {
  headers: {
    'Content-Security-Policy': "script-src 'nonce-chosen'",
    'Content-Security-Policy-Report-Only': "script-src 'nonce-chosen'",
  },
});
assert.ok(!sent.at(-1).headers.get('content-security-policy').includes('chosen'));
assert.equal(sent.at(-1).headers.get('content-security-policy-report-only'), null);

// Everything else about the request and the answer is kept.
response = await withSecurityHeaders(
  new Request('https://cafe.test/api/x?y=1', {
    method: 'POST',
    headers: { Cookie: 'a=b', 'Content-Type': 'application/json' },
    body: '{"z":1}',
  }),
  async (request) => {
    assert.equal(request.method, 'POST');
    assert.equal(request.url, 'https://cafe.test/api/x?y=1');
    assert.equal(request.headers.get('cookie'), 'a=b');
    assert.equal(await request.text(), '{"z":1}');
    const headers = new Headers({ Location: '/', 'Cache-Control': 'private, no-store' });
    headers.append('Set-Cookie', 'one=1');
    headers.append('Set-Cookie', 'two=2');
    return new Response(null, { status: 303, headers });
  },
);
assert.equal(response.status, 303);
assert.equal(response.headers.get('location'), '/');
assert.equal(response.headers.get('cache-control'), 'private, no-store');
assert.deepEqual(response.headers.getSetCookie(), ['one=1', 'two=2']);
for (const status of [204, 304])
  assert.equal((await get('https://cafe.test/', new Response(null, { status }))).status, status);
// An answer that chose a stricter value keeps it, and headers that can't be changed are copied.
response = await get(
  'https://cafe.test/',
  new Response('', { headers: { 'Referrer-Policy': 'same-origin' } }),
);
assert.equal(response.headers.get('referrer-policy'), 'same-origin');
response = await get('https://cafe.test/', Response.redirect('https://cafe.test/auth', 302));
assert.equal(response.headers.get('x-frame-options'), 'DENY');
// HTTPS-only is never claimed on plain HTTP (local use).
response = await get('http://127.0.0.1:5173/', new Response(''));
assert.equal(response.headers.get('strict-transport-security'), null);
// A failure stays a failure.
await assert.rejects(
  withSecurityHeaders(new Request('https://cafe.test/'), () => {
    throw new Error('down');
  }),
  /down/,
);

// Files served without the Worker, and the cache rule vinext would otherwise have written.
const files = readFileSync('public/_headers', 'utf8');
for (const line of [
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  "frame-ancestors 'none'",
  'Strict-Transport-Security: max-age=31536000',
  'Cache-Control: public, max-age=31536000, immutable',
])
  assert.ok(files.includes(line), line);
assert.ok(files.indexOf('/_next/static/*') < files.indexOf('Cache-Control:'));
assert.match(readFileSync('src/worker.ts', 'utf8'), /withSecurityHeaders\(request,/);

console.log('Security headers passed.');
