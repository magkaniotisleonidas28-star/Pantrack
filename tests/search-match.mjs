import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime', { recursive: true });
await build({
  entryPoints: ['src/lib/search-match.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/search-match.mjs',
});
const { matchesSearch } = await import('../.sites-runtime/search-match.mjs');

const latte = { id: 'K7QZ2M9XWQ4PA', label: 'Iced Oat Latte', detail: 'K7QZ2M9XWQ4PA' };
const muffin = { id: 'r-muffin', label: 'Blueberry Muffin' };

// An empty or blank search keeps every choice.
assert.equal(matchesSearch(latte, ''), true);
assert.equal(matchesSearch(muffin, '   '), true);
// Any case, part of a word, words in any order.
assert.equal(matchesSearch(latte, 'latte'), true);
assert.equal(matchesSearch(latte, 'LAT'), true);
assert.equal(matchesSearch(latte, 'latte iced'), true);
// Every word must match somewhere.
assert.equal(matchesSearch(latte, 'iced mocha'), false);
assert.equal(matchesSearch(muffin, 'latte'), false);
// A Clover item can be found by its ID, which is shown as the detail.
assert.equal(matchesSearch(latte, 'k7qz2m'), true);
// A choice with no detail is searched by its label alone.
assert.equal(matchesSearch(muffin, 'r-muffin'), false);

console.log('PASS: searchable link pickers match by label or detail, any case, every word.');
