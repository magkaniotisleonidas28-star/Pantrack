// Money figures from stock (costs step C2): what's on the shelf is worth, and what was thrown
// away. Each amount is priced with its product's cost per unit (C1); products without a cost
// are counted separately so the totals never pretend to be complete.
import type { UnitDimension } from './inventory-consumption-contract';
import { ingredientCost } from './ingredient-cost';
import type { Product } from './pantry';

type Amount = { productId: string; dimension: UnitDimension; minor: string };

/** Grams, millilitres or items in an exact amount (stored in millionths for g and mL). */
const base = (dimension: UnitDimension, minor: string) =>
  dimension === 'count' ? Number(minor) : Number(minor) / 1e6;

/** Cents for an amount of one product, or null when the product has no cost yet. */
export function amountValue(product: Product | undefined, amount: Omit<Amount, 'productId'>) {
  const cost = product ? ingredientCost(product, amount.dimension) : null;
  return cost ? cost.centsPerBase * base(amount.dimension, amount.minor) : null;
}

export type MoneyTotal = { cents: number; unpriced: string[] };

function total(products: Product[], amounts: Amount[]): MoneyTotal {
  let cents = 0;
  const unpriced: string[] = [];
  for (const amount of amounts) {
    if (!(Number(amount.minor) > 0)) continue;
    const value = amountValue(
      products.find((p) => p.id === amount.productId),
      amount,
    );
    if (value === null) unpriced.push(amount.productId);
    else cents += value;
  }
  return { cents, unpriced };
}

/** What everything on the shelf is worth, at what was paid for it. */
export function stockValue(
  products: Product[],
  records: Array<{ productId: string; dimension: UnitDimension; onHand: { minor: string } }>,
) {
  return total(
    products,
    records.map((r) => ({ productId: r.productId, dimension: r.dimension, minor: r.onHand.minor })),
  );
}

/** What the waste cost, from the waste totals (C2's route). */
export function wasteCost(products: Product[], wasted: Amount[]) {
  return total(products, wasted);
}

/** "$1,240.50": whole cents, with thousands separators. */
export function dollars(cents: number) {
  return (Math.round(cents) / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}
