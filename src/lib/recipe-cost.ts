// What one of a menu item costs to make, and what it makes (costs step C3). Each ingredient is
// priced with its product's cost per unit (C1). Options such as oat milk aren't priced here.
import type { ExactQuantity } from './inventory-consumption-contract';
import type { Product } from './pantry';
import { amountValue } from './stock-money';

export type RecipeCost = {
  /** Cents for the ingredients that have a cost. */
  cents: number;
  lines: Array<{ productId: string; cents: number | null }>;
  /** Ingredients without a cost yet, so the total is low by those. */
  missing: number;
};

export function recipeCost(
  ingredients: Array<{ productId: string; quantity: ExactQuantity }>,
  products: Product[],
): RecipeCost {
  let cents = 0,
    missing = 0;
  const lines = ingredients.map((ingredient) => {
    const value = amountValue(
      products.find((p) => p.id === ingredient.productId),
      ingredient.quantity,
    );
    if (value === null) missing++;
    else cents += value;
    return { productId: ingredient.productId, cents: value };
  });
  return { cents, lines, missing };
}

/** Share of the price kept after ingredients: 86 for a $0.62 latte selling at $4.50. */
export function marginPercent(costCents: number, priceCents: number) {
  return priceCents > 0 ? Math.round(((priceCents - costCents) / priceCents) * 100) : null;
}

/** Cents as "$0.62": small costs keep their cents, larger ones too. */
export function centsText(cents: number) {
  return '$' + (Math.round(cents) / 100).toFixed(2);
}
