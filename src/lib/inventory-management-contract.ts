import type { MeasurementSystem } from './unit-preferences';
import type { CuratedUnitId, UnitDefinition } from './inventory-quantities';
import type { ExactQuantity, UnitDimension } from './inventory-consumption-contract';

export type ManagedUnitInput =
  | { kind: 'curated'; id: CuratedUnitId }
  | {
      kind: 'custom';
      id: string;
      label: string;
      dimension: UnitDimension;
      numerator: string;
      denominator: string;
    };

export type ConfigureInventoryInput = {
  companyId: string;
  productId: string;
  operationId: string;
  actor: string;
  stockUnit: ManagedUnitInput;
  purchaseUnitLabel: string;
  purchaseAmount: string;
  purchaseContentUnitId?: string;
  expectedConfigId?: string;
  openingAmount?: string;
  openingPackages?: PackageQuantityInput;
  effectiveAt: string;
};

export type PackageQuantityInput = { packages: string; remainder: string; remainderUnitId: string };

export type PackageStockInput = {
  companyId: string;
  productId: string;
  operationId: string;
  actor: string;
  configId: string;
  expectedVersion: number;
  action: 'receive' | 'incoming' | 'count';
  quantity: PackageQuantityInput;
  effectiveAt: string;
  note: string;
  fromIncoming?: boolean;
  /**
   * Set for a count made at Staff level (decision 0013, step S5): a count far from what
   * Pantrack expects is refused with code "far_off" until it comes back confirmed.
   */
  farOff?: { confirmed: boolean };
};

export type WasteReason = 'end_of_day' | 'spilled' | 'spoiled' | 'preparation_error' | 'other';

export type InventoryMovementInput = {
  companyId: string;
  productId: string;
  operationId: string;
  expectedVersion: number;
  actor: string;
  action: 'receive' | 'use' | 'waste' | 'incoming';
  amount: string;
  unitId: string;
  effectiveAt: string;
  note: string;
  fromIncoming?: boolean;
  wasteReason?: WasteReason;
};

/** A → C order-linked incoming port. Quantities are exact stock-unit minors frozen at authorization. */
export type OrderIncomingLine = {
  lineId: string;
  productId: string;
  configId: string;
  dimension: UnitDimension;
  quantityMinor: string;
};

export type OrderIncomingInput = {
  companyId: string;
  confirmationId: string;
  actor: string;
  lines: readonly OrderIncomingLine[];
};

export type OrderIncomingRow = OrderIncomingLine & {
  receivedMinor: string;
  releasedMinor: string;
  eventId: string;
  actor: string;
  createdAt: string;
};
/**
 * A → C receipt posting for one approved delivery. Per order line: accepted moves from incoming into
 * stock, released will never arrive (leaves incoming only), and excess is stock beyond what the order
 * owed (on-hand only, allowed when the line is completed). All amounts are exact stock-unit minors.
 */
export type OrderReceiptLine = {
  lineId: string;
  acceptedMinor: string;
  releasedMinor: string;
  excessMinor: string;
};

export type OrderReceiptInput = {
  companyId: string;
  confirmationId: string;
  receiptId: string;
  actor: string;
  deliveredAt: string;
  lines: readonly OrderReceiptLine[];
};

export type OrderReceiptRow = OrderReceiptLine & {
  receiptId: string;
  productId: string;
  stockAdded: boolean;
  deliveredAt: string;
  eventId: string;
  actor: string;
  createdAt: string;
};

export type InventoryCountInput = {
  companyId: string;
  productId: string;
  operationId: string;
  expectedVersion: number;
  actor: string;
  amount: string;
  unitId: string;
  effectiveAt: string;
  note: string;
  /**
   * Set for a count made at Staff level (decision 0013, step S5): a count far from what
   * Pantrack expects is refused with code "far_off" until it comes back confirmed.
   */
  farOff?: { confirmed: boolean };
};

export type RecipeAmountInput = {
  productId: string;
  amount: string;
  unitId: string;
};

/** Menus with many milks and syrups need more than the original 16 options per item. */
export const MAX_RECIPE_MODIFIERS = 64;

export type RecipeChoiceGroup = { id: string; name: string; modifierIds: string[] };

/** Each occurrence of the modifier also adds `percent` (1–100) of the option
 * picked from choice group `groupId`, such as light ice adding more of the milk. */
export type ModifierExtra = { groupId: string; percent: number };

export type RecipePublishInput = {
  companyId: string;
  operationId: string;
  actor: string;
  recipeId: string;
  versionId: string;
  name: string;
  expectedActiveVersionId: string | null;
  expectedModifiers: Record<string, string>;
  ingredients: RecipeAmountInput[];
  choices: RecipeChoiceGroup[];
  modifiers: Array<{
    modifierId: string;
    versionId: string;
    name: string;
    deltas: Array<RecipeAmountInput & { signed: boolean }>;
    extra?: ModifierExtra;
  }>;
};

export type RecipeDraftInput = {
  companyId: string;
  recipeId: string;
  draftId: string;
  actor: string;
  name: string;
  ingredients: RecipeAmountInput[];
};

export type ModifierDraftInput = {
  companyId: string;
  recipeId: string;
  modifierId: string;
  draftId: string;
  actor: string;
  name: string;
  deltas: Array<RecipeAmountInput & { signed: boolean }>;
};

export type ActivationInput = {
  companyId: string;
  recipeId: string;
  versionId: string;
  actor: string;
  expectedActiveVersionId: string | null;
};

export type ArchiveInput = Omit<ActivationInput, 'expectedActiveVersionId'>;

export type ModifierActivationInput = ActivationInput & {
  modifierId: string;
};

export type ManagedInventoryRecord = {
  productId: string;
  configId: string;
  dimension: UnitDimension;
  stockUnitId: string;
  stockUnitLabel: string;
  measurementUnit?: UnitDefinition;
  purchase?: {
    label: string;
    quantity: ExactQuantity;
    enteredAmount: string | null;
    enteredUnitId: string | null;
  };
  onHand: ExactQuantity;
  incoming: ExactQuantity;
  estimatedUsed: ExactQuantity;
  version: number;
  latestCountEffectiveAt: string | null;
};

export type InventoryReconciliationView = {
  id: string;
  productId: string;
  measured: ExactQuantity;
  estimateBefore: ExactQuantity | null;
  variance: ExactQuantity | null;
  effectiveAt: string;
  recordedAt: string;
  actor: string;
  note: string;
  opening: boolean;
  /** Flagged on the manager's Home, kept, or undone (decision 0013, step S5b). */
  review?: { flagged: boolean; status: 'open' | 'kept' | 'undone' };
  /** The product's latest count, not an opening count, and not already undone. */
  canUndo?: boolean;
};

export type RecipeVersionView = {
  recipeId: string;
  versionId: string;
  version: number;
  status: 'draft' | 'active' | 'archived';
  name: string;
  activeFrom: string | null;
  activeTo: string | null;
  ingredients: Array<RecipeAmountInput & { quantity: ExactQuantity }>;
  choices?: RecipeChoiceGroup[];
};

export type ModifierVersionView = {
  recipeId: string;
  modifierId: string;
  versionId: string;
  version: number;
  status: 'draft' | 'active' | 'archived';
  name: string;
  activeFrom: string | null;
  activeTo: string | null;
  deltas: Array<RecipeAmountInput & { quantity: ExactQuantity }>;
  extra?: ModifierExtra;
};

export type LegacyM3Review = {
  products: Array<{ productId: string; changedSinceBackfill: boolean; needsOpeningCount: boolean }>;
  recipes: Array<{
    recipeId: string;
    changedSinceBackfill: boolean;
    needsReviewedVersion: boolean;
  }>;
};

export type InventoryManagementView = {
  records: ManagedInventoryRecord[];
  reconciliations: InventoryReconciliationView[];
  legacyRecipeIds: string[];
  legacyRecipes?: Array<{ recipeId: string; versionId: string; name: string }>;
  recipes: RecipeVersionView[];
  modifiers: ModifierVersionView[];
  legacyReview: LegacyM3Review;
  /** The café's everyday units for showing and entering amounts. */
  measurementSystem?: MeasurementSystem;
};

export interface InventoryManagementService {
  configure(input: ConfigureInventoryInput): Promise<ManagedInventoryRecord>;
  recordMovement(input: InventoryMovementInput): Promise<ManagedInventoryRecord>;
  recordCount(input: InventoryCountInput): Promise<ManagedInventoryRecord>;
  saveRecipeDraft(input: RecipeDraftInput): Promise<RecipeVersionView>;
  activateRecipe(input: ActivationInput): Promise<RecipeVersionView>;
  archiveRecipe(input: ArchiveInput): Promise<RecipeVersionView>;
  saveModifierDraft(input: ModifierDraftInput): Promise<ModifierVersionView>;
  activateModifier(input: ModifierActivationInput): Promise<ModifierVersionView>;
  archiveModifier(input: ArchiveInput & { modifierId: string }): Promise<ModifierVersionView>;
  read(companyId: string): Promise<InventoryManagementView>;
}
