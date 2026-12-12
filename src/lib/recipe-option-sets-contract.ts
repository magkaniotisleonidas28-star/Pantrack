import type { RecipeAmountInput } from './inventory-management-contract';

/**
 * A choice with no changes has no stock effect, such as "extra hot".
 * `extraPercent` (optional add-ons only) also adds that share of the option the
 * customer picked in the item's pick-one set, such as light ice adding 25% more milk.
 */
export type OptionChoice = {
  id: string;
  name: string;
  changes: RecipeAmountInput[];
  extraPercent?: number;
};

/**
 * "one": the customer must pick exactly one (milk), published as a choice group.
 * "addons": optional, several may apply (syrups, ice), published as plain modifiers.
 */
export type OptionSetKind = 'one' | 'addons';

export type OptionSetView = {
  id: string;
  revision: number;
  name: string;
  kind: OptionSetKind;
  choices: OptionChoice[];
  updatedAt: string;
};

export type OptionLinkView = {
  recipeId: string;
  setId: string;
  position: number;
  /** Choice ID to an amount replacing that choice's single change on this item. */
  overrides: Record<string, string>;
  /** The set revision last published onto this item, or null when not yet applied. */
  appliedRevision: number | null;
};

export type OptionSetsView = { sets: OptionSetView[]; links: OptionLinkView[] };

/**
 * "pending": not updated in this request; the screen updates it next, one item
 * per request. Each item takes many database queries and D1 allows only 1,000
 * per request, so one save never updates more than OPTION_ITEMS_PER_REQUEST.
 */
export type OptionApplyResult = {
  recipeId: string;
  status: 'applied' | 'unchanged' | 'failed' | 'pending';
  message?: string;
};

export const OPTION_ITEMS_PER_REQUEST = 4;

/** Generated modifier and choice-group identities stay stable across set revisions. */
export const optionModifierId = (setId: string, choiceId: string) => `opt-${setId}-${choiceId}`;
export const optionGroupId = (setId: string) => `opt-${setId}`;
export const isOptionGenerated = (id: string) => id.startsWith('opt-');
