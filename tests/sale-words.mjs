import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';

// The Sales page in plain words (Sales and menu cleanup): every sale state and pause reason
// Pantrack can give reads as words, never as an internal code.
const out = '.sites-runtime/sale-words';
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['src/lib/sales-hold-labels.ts'],
  outfile: `${out}/bundle.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
});
const w = await import(`../${out}/bundle.mjs`);
const code = /\b[a-z]+_[a-z_]+\b/;

for (const reason of [
  'unknown_item',
  'unknown_modifier',
  'unknown_variation',
  'required_choice_missing',
  'ambiguous_preparation',
  'ambiguous_occurrence_time',
  'before_count_cutoff',
  'opening_count_required',
  'inventory_not_configured',
  'unit_incompatible',
  'unit_unclassified',
  'invalid_quantity',
  'negative_modifier_result',
  'recipe_version_not_found',
  'modifier_version_not_found',
  'stale_inventory',
  'clover_custom_amount',
  'clover_sold_by_weight',
  'clover_order_too_large',
  'clover_refund_mismatch',
  'clover_unreadable_order',
  'deleted_order_detail_unavailable',
  'something_new',
]) {
  assert.doesNotMatch(w.holdReasonText(reason), code, reason);
  assert.doesNotMatch(w.nextStepText(reason), code, reason);
  assert.doesNotMatch(w.saleResult('held', reason).text, code, reason);
}
assert.equal(w.holdReasonText('something_new'), 'Needs a manager to check it');
assert.equal(
  w.holdReasonText('unknown_item,unknown_item,unknown_modifier'),
  'An item isn’t linked to a recipe · An option isn’t linked to a recipe option',
  'Each reason once',
);
assert.match(w.nextStepText('unknown_item'), /Not tracked/);
assert.match(w.nextStepText('before_count_cutoff'), /dismiss/);
assert.match(w.nextStepText('clover_custom_amount'), /Nothing was taken/);
assert.equal(w.holdReasonText('recipe_version_not_found'), 'Sold before its recipe was set up');
assert.match(w.nextStepText('recipe_version_not_found'), /only count for sales after/);

for (const [state, reason, text, tone] of [
  ['applied', 'inventory_applied', 'Taken off stock', 'good'],
  ['applied', null, 'Taken off stock', 'good'],
  ['applied', 'not_tracked_noop', 'Nothing to take: only Not tracked items', 'good'],
  ['applied', 'inventory_reconciled', 'Checked: already taken off stock', 'good'],
  ['held', 'unknown_item', 'Paused: An item isn’t linked to a recipe', 'warn'],
  ['failed', 'interrupted', 'Didn’t finish', 'bad'],
  ['processing', null, 'Being taken off stock', 'neutral'],
  ['received', null, 'Being taken off stock', 'neutral'],
  ['dismissed', 'conflict_dismissed', 'Dismissed: nothing taken', 'neutral'],
  ['superseded', 'newer_revision', 'Replaced by a newer version from Clover', 'neutral'],
  ['mystery', null, 'Needs a manager to check it', 'warn'],
]) {
  assert.deepEqual(w.saleResult(state, reason), { text, tone }, `${state} ${reason}`);
}

assert.equal(
  w.saleSource({ sourceKind: 'native', provider: 'clover', externalReference: '4H2AW0KE5DR9G' }),
  'Clover order 4H2AW0KE5DR9G',
);
assert.equal(
  w.saleSource({ sourceKind: 'manual', provider: 'manual', externalReference: 'Monday close' }),
  'Entered by hand: Monday close',
);
assert.equal(
  w.saleSource({ sourceKind: 'csv', externalReference: 'Till export' }),
  'Register file: Till export',
);
assert.equal(w.saleSource({ sourceKind: 'bridge', externalReference: '' }), 'Imported');
assert.equal(w.isUnreadableClover('clover_custom_amount,unknown_item'), true);
console.log('PASS: sale states, pause reasons and next steps read as plain words.');
