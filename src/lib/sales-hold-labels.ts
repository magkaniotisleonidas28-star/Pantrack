/** Plain words for sales: why one is paused, what happened to it, and what to do next. */
const LABELS: Record<string, string> = {
  clover_custom_amount: 'Custom amount with no menu item',
  clover_sold_by_weight: 'Item sold by weight or a part quantity',
  clover_order_too_large: 'Very large order (100 or more lines)',
  clover_refund_mismatch: 'Refund details don’t add up',
  clover_unreadable_order: 'Clover order details couldn’t be read',
  unknown_item: 'An item isn’t linked to a recipe',
  unknown_modifier: 'An option isn’t linked to a recipe option',
  unknown_variation: 'A size or variation isn’t linked',
  required_choice_missing: 'A required choice, such as the milk, is missing',
  ambiguous_preparation: 'It isn’t clear how the item was made',
  ambiguous_occurrence_time: 'When it was sold needs confirming',
  before_count_cutoff: 'Sold before the latest stock count',
  opening_count_required: 'An ingredient has no opening count yet',
  inventory_not_configured: 'An ingredient isn’t set up in stock yet',
  unit_incompatible: 'An ingredient’s unit doesn’t match the recipe',
  unit_unclassified: 'An ingredient’s unit doesn’t match the recipe',
  invalid_quantity: 'It would take more than the stock on record',
  negative_modifier_result: 'An option would take a negative amount',
  recipe_version_not_found: 'Sold before its recipe was set up',
  modifier_version_not_found: 'Sold before one of its options was set up',
  stale_inventory: 'Stock changed while it was being applied',
  deleted_order_detail_unavailable: 'The order was deleted in Clover',
  partially_refunded: 'Partly refunded',
  correction_required: 'Needs a stock correction',
  interrupted: 'Stopped part way',
  // What happened to sales that aren't paused.
  inventory_applied: 'Taken off stock',
  inventory_replayed: 'Taken off stock after review',
  inventory_reconciled: 'Checked: already taken off stock',
  not_tracked_noop: 'Nothing to take: only Not tracked items',
  policy_noop: 'Nothing to take',
  newer_revision: 'Changed in Clover; the newer version replaced it',
  occurrence_confirmed: 'Time confirmed',
  correction_requested: 'Correction requested',
  correction_applied: 'Stock corrected',
};

/** True when the sale was paused because Clover's order couldn't be read. */
export function isUnreadableClover(reasons: string | null | undefined) {
  return (reasons ?? '').split(',').some((reason) => reason.startsWith('clover_'));
}

/** Each reason in plain words; one Pantrack has no words for reads as a general check. */
export function holdReasonText(reasons: string | null | undefined) {
  return [
    ...new Set(
      (reasons ?? '')
        .split(',')
        .filter(Boolean)
        .map((reason) => LABELS[reason] ?? 'Needs a manager to check it'),
    ),
  ].join(' · ');
}

/** What to do with a paused sale, in a few words, by its reasons. */
export function nextStepText(reasons: string | null | undefined) {
  const list = (reasons ?? '').split(',').filter(Boolean);
  const has = (...codes: string[]) => list.some((reason) => codes.includes(reason));
  if (isUnreadableClover(reasons)) return 'Check it in Clover, then dismiss or enter by hand.';
  if (has('unknown_item', 'unknown_modifier', 'unknown_variation'))
    return 'Link it or mark it Not tracked above, then try again.';
  if (has('opening_count_required', 'inventory_not_configured'))
    return 'Count the ingredient in Stock, then try again.';
  if (has('before_count_cutoff')) return 'A later count already includes it. Dismiss it.';
  if (has('ambiguous_occurrence_time')) return 'Enter when it was sold.';
  if (has('unit_incompatible', 'unit_unclassified'))
    return 'Fix the recipe’s units, then try again.';
  if (has('invalid_quantity')) return 'Count the ingredient, then try again.';
  if (has('recipe_version_not_found', 'modifier_version_not_found'))
    return 'Dismiss, or enter it again by hand.';
  if (has('required_choice_missing', 'ambiguous_preparation'))
    return 'Enter it by hand with the choice, then dismiss.';
  return 'Try again, or dismiss it.';
}

/** Trying again helps only once something was fixed, not when the sale itself can't apply. */
export function canTryAgain(reasons: string | null | undefined) {
  const list = (reasons ?? '').split(',').filter(Boolean);
  return !(
    isUnreadableClover(reasons) ||
    list.some((reason) =>
      [
        'before_count_cutoff',
        'ambiguous_occurrence_time',
        'recipe_version_not_found',
        'modifier_version_not_found',
        'required_choice_missing',
        'ambiguous_preparation',
      ].includes(reason),
    )
  );
}

export type SaleTone = 'good' | 'warn' | 'bad' | 'neutral';

/** A sale's result in a few words, and how it should look. */
export function saleResult(
  state: string,
  reason: string | null | undefined,
): { text: string; tone: SaleTone } {
  if (state === 'applied')
    return {
      text:
        reason && reason !== 'interrupted' && LABELS[reason] ? LABELS[reason] : 'Taken off stock',
      tone: 'good',
    };
  if (state === 'held') return { text: 'Paused: ' + holdReasonText(reason), tone: 'warn' };
  if (state === 'failed') return { text: 'Didn’t finish', tone: 'bad' };
  if (state === 'processing' || state === 'received')
    return { text: 'Being taken off stock', tone: 'neutral' };
  if (state === 'dismissed') return { text: 'Dismissed: nothing taken', tone: 'neutral' };
  if (state === 'superseded')
    return { text: 'Replaced by a newer version from Clover', tone: 'neutral' };
  return { text: 'Needs a manager to check it', tone: 'warn' };
}

/** A sale's name and where it came from, without internal codes. */
export function saleSource(event: {
  sourceKind?: string;
  provider?: string;
  externalReference?: string;
}) {
  const reference = event.externalReference ?? '';
  if (event.sourceKind === 'native' || event.provider === 'clover')
    return { name: `Clover order ${reference.split(':').pop() ?? ''}`.trim(), from: 'Clover' };
  if (event.sourceKind === 'csv') return { name: reference || 'Register file', from: 'File' };
  if (event.sourceKind === 'manual') return { name: reference || 'Sales', from: 'By hand' };
  return { name: reference || 'Imported sales', from: 'Imported' };
}
