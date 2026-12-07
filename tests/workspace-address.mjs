// Page addresses (owner review, 2026-11-28). The built site is checked in a real browser by
// scripts/page-addresses-check.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime/workspace-address', { recursive: true });
writeFileSync(
  '.sites-runtime/workspace-address/entry.ts',
  `export * from '../../src/lib/workspace-address';
export { policyNonce, contentSecurityPolicy } from '../../src/lib/security-headers';
export * from '../../src/components/workspace/workspace-navigation';`,
);
await build({
  entryPoints: ['.sites-runtime/workspace-address/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/workspace-address/bundle.mjs',
});
const a = await import('../.sites-runtime/workspace-address/bundle.mjs');

// Every page and section has its own address, and the address leads back to it.
const sections = {
  inventory: a.exactInventorySections,
  sales: a.salesSections,
  waste: a.wasteSections,
  suppliers: a.supplierSections,
};
const pages = [
  ...['home', 'order', 'catalog', 'history', 'purchasing', 'weekly-drafts'],
  ...['spending-limits', 'payments', 'setup'],
].map((page) => ({ page }));
for (const [page, list] of Object.entries(sections))
  for (const { id } of list) pages.push({ page, section: id });
const paths = pages.map(a.workspacePath);
assert.equal(new Set(paths).size, paths.length, 'No two pages share an address');
for (const [i, place] of pages.entries()) {
  assert.deepEqual(a.workspacePlace(paths[i]), place);
  assert.match(paths[i], /^\/([a-z-]+(\/[a-z-]+)?)?$/);
  assert.doesNotMatch(paths[i], /^\/(api|auth|invite|_next)\b/, 'Not a page of another kind');
}
// Every page in the menu has one.
const source = readFileSync('src/components/workspace/workspace.tsx', 'utf8');
const menu = [...source.matchAll(/\{value:'([a-z-]+)',label:'[^']+',icon:\w+,group:/g)].map(
  (m) => m[1],
);
assert.ok(menu.length >= 13);
// A menu item can open a section of another page (2026-12-07: What to buy is Inventory's plan).
const opens = { 'what-to-buy': { page: 'inventory', section: 'plan' } };
assert.equal(a.workspacePath(opens['what-to-buy']), '/inventory/purchasing-plan');
for (const page of menu)
  assert.ok(page === 'home' || a.workspacePath(opens[page] ?? { page }) !== '/', page);

assert.equal(a.workspacePath({ page: 'inventory', section: 'stock' }), '/inventory');
assert.equal(a.workspacePath({ page: 'inventory', section: 'made-up' }), '/inventory');
assert.equal(a.workspacePath({ page: 'made-up' }), '/');
assert.deepEqual(a.workspacePlace('/inventory/recipes/'), {
  page: 'inventory',
  section: 'recipes',
});
for (const path of ['', '//', '/Inventory', '/inventory/stock', '/inventory/recipes/x', '/nope'])
  assert.equal(a.workspacePlace(path), null, path);

// Opening.
assert.deepEqual(a.openingPlace('/sales/history', ''), { page: 'sales', section: 'history' });
assert.deepEqual(a.openingPlace('/', '?company=x&clover=connected'), { page: 'setup' });
assert.deepEqual(a.openingPlace('/', '?company=x&payment_setup=done'), { page: 'payments' });
assert.deepEqual(a.openingPlace('/auth', ''), { page: 'home' });
// Moving on keeps the café and drops the rest.
assert.equal(
  a.workspaceHref({ page: 'history' }, '?company=a%20b&clover=failed&reason=x'),
  '/orders?company=a+b',
);
assert.equal(a.workspaceHref({ page: 'home' }, '?session_id=secret'), '/');
// Signing in returns only to a workspace page on this site.
assert.equal(a.signInReturn('/products', '?company=x'), '/products?company=x');
for (const path of ['/', '/auth', '/auth/signout', '/invite', '//', '//evil.test', '/\\evil.test'])
  assert.equal(a.signInReturn(path, ''), '/', path);

// The early script carries this request's nonce, and only when there is one.
const policy = a.contentSecurityPolicy({ nonce: 'abc+/9==' });
assert.equal(a.policyNonce(policy), 'abc+/9==');
assert.equal(a.policyNonce(a.contentSecurityPolicy({ nonce: 'x', development: true })), undefined);
assert.equal(a.policyNonce(null), undefined);
// It leaves back alone unless the workspace handled it.
let listener;
new Function('addEventListener', 'window', a.EARLY_BACK_SCRIPT)(
  (type, run) => {
    assert.equal(type, 'popstate');
    listener = run;
  },
  (globalThis.fakeWindow = {}),
);
const stopped = () => {
  let count = 0;
  listener({ stopImmediatePropagation: () => count++ });
  return count;
};
assert.equal(stopped(), 0, 'Workspace not open');
globalThis.fakeWindow.pantrackBack = () => false;
assert.equal(stopped(), 0, 'Not a workspace address');
globalThis.fakeWindow.pantrackBack = () => true;
assert.equal(stopped(), 1, 'Handled');

console.log('Workspace addresses passed.');
