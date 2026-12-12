import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('.sites-runtime', { recursive: true });
await build({
  entryPoints: ['src/components/workspace/recipe-list-items.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: '.sites-runtime/recipe-list-items.mjs',
});
const { recipeListItems } = await import('../.sites-runtime/recipe-list-items.mjs');

const version = (recipeId, name, v, status) => ({
  recipeId,
  versionId: `${recipeId}-v${v}`,
  name,
  version: v,
  status,
  activeFrom: null,
  activeTo: null,
  ingredients: [],
});
// The server lists versions newest first within each item.
const recipes = [
  version('latte', 'Latte', 2, 'active'),
  version('latte', 'Latte', 1, 'archived'),
  version('mocha', 'Mocha', 3, 'archived'),
  version('mocha', 'Mocha', 2, 'archived'),
  version('chai', 'Chai', 1, 'draft'),
  version('scone', 'Almond scone', 1, 'archived'),
];
const names = (list) => list.map((r) => `${r.name} v${r.version} ${r.status}`);

// Archived items are hidden by default, and only they are counted as archived.
let result = recipeListItems(recipes, { search: '', showArchived: false });
assert.deepEqual(names(result.items), ['Chai v1 draft', 'Latte v2 active']);
assert.equal(result.archivedCount, 2);

// Showing archived items puts them after the items in use, newest version shown.
result = recipeListItems(recipes, { search: '', showArchived: true });
assert.deepEqual(names(result.items), [
  'Chai v1 draft',
  'Latte v2 active',
  'Almond scone v1 archived',
  'Mocha v3 archived',
]);
assert.equal(result.archivedCount, 2);

// Search applies to both, and the archived count follows the search.
result = recipeListItems(recipes, { search: 'MOC', showArchived: false });
assert.deepEqual(names(result.items), []);
assert.equal(result.archivedCount, 1);
result = recipeListItems(recipes, { search: 'moc', showArchived: true });
assert.deepEqual(names(result.items), ['Mocha v3 archived']);
result = recipeListItems(recipes, { search: 'latte', showArchived: true });
assert.deepEqual(names(result.items), ['Latte v2 active']);
assert.equal(result.archivedCount, 0);

// An item with an older archived version but a current one is in use, not archived.
result = recipeListItems([version('latte', 'Latte', 1, 'archived'), version('latte', 'Latte', 2, 'active')], {
  search: '',
  showArchived: false,
});
assert.deepEqual(names(result.items), ['Latte v2 active']);
assert.equal(result.archivedCount, 0);

// No items at all.
assert.deepEqual(recipeListItems([], { search: '', showArchived: false }), { items: [], archivedCount: 0 });

console.log('Recipe list items: archived items hidden by default and shown on request.');
