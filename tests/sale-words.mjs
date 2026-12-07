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
assert.equal(
  w.nextStepText('before_count_cutoff'),
  'A later count already includes it. Dismiss it.',
);
assert.match(w.nextStepText('clover_custom_amount'), /Check it in Clover/);
assert.equal(w.holdReasonText('recipe_version_not_found'), 'Sold before its recipe was set up');
assert.equal(w.nextStepText('recipe_version_not_found'), 'Dismiss, or enter it again by hand.');
// Hints stay short: a few words, one sentence or two.
for (const reason of ['unknown_item', 'opening_count_required', 'clover_custom_amount', 'x'])
  assert.ok(w.nextStepText(reason).split(' ').length <= 12, reason);
// Try again shows only where fixing something can help.
for (const reason of ['unknown_item', 'opening_count_required', 'invalid_quantity', 'x'])
  assert.equal(w.canTryAgain(reason), true, reason);
for (const reason of [
  'before_count_cutoff',
  'ambiguous_occurrence_time',
  'recipe_version_not_found',
  'required_choice_missing',
  'clover_custom_amount',
  'unknown_item,before_count_cutoff',
])
  assert.equal(w.canTryAgain(reason), false, reason);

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

assert.deepEqual(
  w.saleSource({ sourceKind: 'native', provider: 'clover', externalReference: '4H2AW0KE5DR9G' }),
  { name: 'Clover order 4H2AW0KE5DR9G', from: 'Clover' },
);
assert.deepEqual(
  w.saleSource({ sourceKind: 'manual', provider: 'manual', externalReference: 'Monday close' }),
  { name: 'Monday close', from: 'By hand' },
);
assert.deepEqual(w.saleSource({ sourceKind: 'csv', externalReference: 'Till export' }), {
  name: 'Till export',
  from: 'File',
});
assert.deepEqual(w.saleSource({ sourceKind: 'bridge', externalReference: '' }), {
  name: 'Imported sales',
  from: 'Imported',
});
assert.equal(w.isUnreadableClover('clover_custom_amount,unknown_item'), true);
console.log('PASS: sale states, pause reasons and next steps read as plain words.');
