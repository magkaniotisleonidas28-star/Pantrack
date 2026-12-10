// What one unit of an ingredient costs (costs step C1, owner's choice of 2026-12-07). A product's
// estimated price is per order unit ("$24.00 per case"); its pack says what that holds ("4 × 1
// gallon"), or the owner says it once ("one case holds 4 gallons"). Cost per unit follows.
// Money is an estimate, so ordinary numbers are fine here; stock amounts stay exact elsewhere.
import type { UnitDimension } from './inventory-consumption-contract';
import { curatedUnit, type CuratedUnitId } from './inventory-quantities';

/** How much one order unit (a case, a bag) holds, as the owner or the pack says. */
export type OrderUnitContents = { amount: string; unitId: CuratedUnitId };

const PACK_UNITS: Array<[RegExp, CuratedUnitId]> = [
  [/^fl\.?\s*oz$/, 'fl_oz_us'],
  [/^(ml|millilit(er|re)s?)$/, 'mL'],
  [/^(l|lit(er|re)s?)$/, 'L'],
  [/^(gal|gallons?)$/, 'gallon_us'],
  [/^(qt|quarts?)$/, 'quart_us'],
  [/^(pt|pints?)$/, 'pint_us'],
  [/^(lbs?|pounds?)$/, 'lb'],
  [/^(oz|ounces?)$/, 'oz_mass'],
  [/^(kg|kilos?|kilograms?)$/, 'kg'],
  [/^(g|grams?)$/, 'g'],
];
/** A measure from a word on a pack or invoice ("gal", "lb", "fl oz"), or undefined. */
export const unitOf = (word: string) =>
  PACK_UNITS.find(([pattern]) => pattern.test(word.trim()))?.[1];

export type PackText = {
  /** Items in one order unit: 4 in "4 × 1 gallon", 1 in "5 lb bag". */
  items: number;
  /** One item's size, or null for plain counts such as "1,000 cups". */
  each: { amount: string; unitId: CuratedUnitId } | null;
  container: string | null;
};

/** Reads a pack as typed in a product's buying details, or null when it can't tell. */
export function readPackText(text: string): PackText | null {
  const clean = text.trim().toLowerCase().replace(/,/g, '');
  const multi = clean.match(/^(\d+)\s*[×x]\s*([\d.]+)\s*([a-z. ]+?)\s*(?:\/.*)?$/);
  if (multi) {
    const unitId = unitOf(multi[3]);
    return unitId
      ? { items: Number(multi[1]), each: { amount: multi[2], unitId }, container: null }
      : null;
  }
  const single = clean.match(
    /^([\d.]+)\s*([a-z. ]+?)(?:\s+(bag|bottle|box|carton|case|jar|jug|tub|tin|pack|sack))?$/,
  );
  if (!single) return null;
  const unitId = unitOf(single[2]);
  if (unitId)
    return { items: 1, each: { amount: single[1], unitId }, container: single[3] ?? null };
  if (/^\d+$/.test(single[1])) return { items: Number(single[1]), each: null, container: null };
  return null;
}

type Priced = {
  price: number;
  priceKnown?: boolean;
  pack: string;
  unit: string;
  contents?: OrderUnitContents;
};

/**
 * How much one order unit holds, in the way the product is stocked when that's known: "4 × 1
 * gallon" is 4 gallons, or 4 each for a product counted in cartons. The owner's answer wins.
 */
export function orderUnitContents(
  product: Priced,
  dimension?: UnitDimension,
): OrderUnitContents | null {
  const fits = (contents: OrderUnitContents) =>
    !dimension || curatedUnit(contents.unitId).dimension === dimension ? contents : null;
  if (product.contents) return fits(product.contents);
  const pack = readPackText(product.pack);
  if (!pack) return null;
  if (dimension === 'count' || !pack.each)
    return fits({ amount: String(pack.items), unitId: 'each' });
  const total = Number(pack.each.amount) * pack.items;
  return Number.isFinite(total) && total > 0
    ? fits({ amount: String(Math.round(total * 1e6) / 1e6), unitId: pack.each.unitId })
    : null;
}

export type IngredientCost = {
  /** Cents for one of `unitId`. */
  cents: number;
  unitId: CuratedUnitId;
  /** Cents for one gram, millilitre or item, for adding costs up. */
  centsPerBase: number;
};

/** The cost of one unit, or null when there's no price or Pantrack can't tell what it holds. */
export function ingredientCost(product: Priced, dimension?: UnitDimension): IngredientCost | null {
  if (product.priceKnown === false || !(product.price > 0)) return null;
  const contents = orderUnitContents(product, dimension);
  const amount = contents ? Number(contents.amount) : NaN;
  if (!contents || !(amount > 0)) return null;
  const unit = curatedUnit(contents.unitId),
    baseInOne = Number(unit.numerator) / Number(unit.denominator);
  const cents = product.price / amount;
  return { cents, unitId: contents.unitId, centsPerBase: cents / baseInOne };
}

const SHORT: Partial<Record<CuratedUnitId, string>> = {
  fl_oz_us: 'fl oz',
  oz_mass: 'oz',
  L: 'L',
  kg: 'kg',
  gallon_us: 'gallon',
  quart_us: 'quart',
  pint_us: 'pint',
  cup_us: 'cup',
  tsp_us: 'tsp',
  tbsp_us: 'tbsp',
};

/**
 * Costs in mL or g are hard to picture, so they show in the café's everyday units instead:
 * per fl oz or oz for US cafés, per L or kg for metric ones. Other units stay as bought.
 */
export function everydayCost(cost: IngredientCost, system: 'us' | 'metric'): IngredientCost {
  const target: CuratedUnitId | null =
    cost.unitId === 'mL'
      ? system === 'us'
        ? 'fl_oz_us'
        : 'L'
      : cost.unitId === 'g'
        ? system === 'us'
          ? 'oz_mass'
          : 'kg'
        : null;
  if (!target) return cost;
  const unit = curatedUnit(target);
  return {
    cents: cost.centsPerBase * (Number(unit.numerator) / Number(unit.denominator)),
    unitId: target,
    centsPerBase: cost.centsPerBase,
  };
}

/** "$6.00 per gallon", "$0.07 each"; small amounts keep enough places to mean something. */
export function costText(cost: IngredientCost) {
  const dollars = cost.cents / 100,
    places = dollars >= 1 ? 2 : dollars >= 0.1 ? 3 : 4;
  const money = '$' + dollars.toFixed(places).replace(/(\.\d\d\d*?)0+$/, '$1');
  return cost.unitId === 'each'
    ? `${money} each`
    : `${money} per ${SHORT[cost.unitId] ?? cost.unitId}`;
}
