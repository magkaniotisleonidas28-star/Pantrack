// R4d (decision 0017): an invoice's lines against the café's prices and that day's recorded
// deliveries. Pure: the caller loads the products, their stock set-up and the deliveries.
//
// Units: a line in the product's buying unit ("case", or left blank) compares directly; a line in
// a measure ("gal", "lb", "each") is turned into buying units through what one holds: the stock
// set-up's amount, else the pack as costs (C1) reads it. Any other unit isn't compared, and
// neither is a product whose lines disagree on the price: Pantrack never guesses.
import type { UnitDimension } from './inventory-consumption-contract';
import { orderUnitContents, unitOf, type OrderUnitContents } from './ingredient-cost';
import { curatedUnit, toCanonical, type CuratedUnitId } from './inventory-quantities';
import {
  PRODUCT_PRICE_MAX,
  type InvoiceComparison,
  type InvoiceDeliveryCheck,
  type InvoiceLineInput,
  type InvoicePriceCheck,
  type InvoiceProductCheck,
} from './supplier-invoice-contract';

export type ComparedProduct = {
  id: string;
  name: string;
  /** The buying unit its price is for ("case"). */
  unit: string;
  pack: string;
  /** The café's price per buying unit, in cents; null when it has none. */
  price: number | null;
  contents?: OrderUnitContents;
};
export type StockSetup = {
  dimension: UnitDimension;
  /** What one buying unit holds, in stock minor units, when the set-up says. */
  purchaseMinor: string | null;
  purchaseLabel: string;
};
export type ComparisonInput = {
  lines: readonly (InvoiceLineInput & { productRemoved?: boolean })[];
  /** The café's active products. */
  products: ReadonlyMap<string, ComparedProduct>;
  /** Set-ups of the products counted in stock; the others aren't checked against deliveries. */
  stock: ReadonlyMap<string, StockSetup>;
  /** Stock minor units recorded as arriving that day, by product (none when absent). */
  arrived: ReadonlyMap<string, bigint>;
};

const ZERO = BigInt(0);
const TWO = BigInt(2);
const THOUSAND = BigInt(1000);

// Short forms seen on invoices. "ct" is left out: it means count on some, carton on others.
const SHORT: Readonly<Record<string, string>> = {
  cs: 'case',
  bx: 'box',
  bg: 'bag',
  pk: 'pack',
  pkg: 'pack',
  ctn: 'carton',
  btl: 'bottle',
  ea: 'each',
  pc: 'each',
  pcs: 'each',
  piece: 'each',
};

/** The ways a unit word may be written: "Cases." is case; "bx" is box. */
function forms(text: string): Set<string> {
  const clean = text.toLowerCase().replace(/\.+$/, '').replace(/\s+/g, ' ').trim();
  const found = new Set<string>();
  if (!clean) return found;
  found.add(clean);
  if (clean.endsWith('es')) found.add(clean.slice(0, -2));
  if (clean.endsWith('s')) found.add(clean.slice(0, -1));
  for (const form of [...found]) if (SHORT[form]) found.add(SHORT[form]);
  return found;
}
/** The measure a unit word names ("gal" and "gallon" both name a US gallon), if any. */
const measureOf = (text: string) => unitOf(text.toLowerCase().replace(/\.+$/, '').trim());
const sameWord = (a: string, b: string) => {
  const other = forms(b);
  if ([...forms(a)].some((form) => other.has(form))) return true;
  // R4h: "6 gal" for milk bought by the "gallon" is 6 of its buying unit.
  const measure = measureOf(a);
  return !!measure && measure === measureOf(b);
};

type LineUnit = { kind: 'buying' } | { kind: 'measure'; unitId: CuratedUnitId };

/** How a line's unit relates to the product: its buying unit, a measure, or neither (null). */
export function lineUnit(
  text: string | null,
  product: Pick<ComparedProduct, 'unit'>,
  setup?: Pick<StockSetup, 'purchaseLabel'>,
): LineUnit | null {
  const unit = (text ?? '').trim();
  // A blank unit is the buying unit: that's what the price is usually for.
  if (!unit) return { kind: 'buying' };
  if (sameWord(unit, product.unit) || (setup && sameWord(unit, setup.purchaseLabel)))
    return { kind: 'buying' };
  if (forms(unit).has('each')) return { kind: 'measure', unitId: 'each' };
  const measure = measureOf(unit);
  return measure ? { kind: 'measure', unitId: measure } : null;
}

type Amount = { dimension: UnitDimension; minor: bigint };

function amountOf(amount: string, unitId: CuratedUnitId, productId: string): Amount | null {
  try {
    const exact = toCanonical(amount, curatedUnit(unitId), { companyId: '', productId });
    const minor = BigInt(exact.minor);
    return minor > ZERO ? { dimension: exact.dimension, minor } : null;
  } catch {
    return null;
  }
}

/** What one buying unit holds: the stock set-up's amount, else the pack (costs, C1). */
function buyingContents(product: ComparedProduct, setup?: StockSetup): Amount | null {
  if (setup?.purchaseMinor && /^[1-9]\d{0,17}$/.test(setup.purchaseMinor))
    return { dimension: setup.dimension, minor: BigInt(setup.purchaseMinor) };
  const contents = orderUnitContents({ ...product, price: product.price ?? 0 }, setup?.dimension);
  return contents ? amountOf(contents.amount, contents.unitId, product.id) : null;
}

/** Halves round up; both are positive. */
const divided = (top: bigint, bottom: bigint) => (top * TWO + bottom) / (bottom * TWO);

/** How much one of the line's unit is, in minor units of `dimension`, or null. */
function oneOf(
  unit: LineUnit,
  contents: Amount | null,
  dimension: UnitDimension,
  productId: string,
): bigint | null {
  const one = unit.kind === 'buying' ? contents : amountOf('1', unit.unitId, productId);
  return one && one.dimension === dimension ? one.minor : null;
}

function priceCheck(
  product: ComparedProduct,
  lines: readonly InvoiceLineInput[],
  setup?: StockSetup,
): InvoicePriceCheck {
  const contents = buyingContents(product, setup);
  const prices = new Set<number>();
  for (const line of lines) {
    // A free line (a sample, a replacement) says nothing about the price.
    if (line.unitPrice === null || line.unitPrice <= 0) continue;
    const unit = lineUnit(line.unit, product, setup);
    if (!unit) return { kind: 'unit' };
    if (unit.kind === 'buying') {
      prices.add(line.unitPrice);
      continue;
    }
    if (!contents) return { kind: 'unit' };
    const one = oneOf(unit, contents, contents.dimension, product.id);
    if (one === null) return { kind: 'unit' };
    prices.add(Number(divided(BigInt(line.unitPrice) * contents.minor, one)));
  }
  if (prices.size === 0) return { kind: 'none' };
  if (prices.size > 1) return { kind: 'two_prices' };
  const [to] = prices;
  if (to <= 0 || to > PRODUCT_PRICE_MAX) return { kind: 'none' };
  const from = product.price;
  return {
    kind: from === null ? 'new' : to > from ? 'up' : to < from ? 'down' : 'same',
    from,
    to,
  };
}

/**
 * What a product's lines billed, in stock minor units, and how much one of the first line's unit
 * is; null when any line's unit can't be turned into stock units.
 */
function billedOf(
  product: ComparedProduct,
  lines: readonly InvoiceLineInput[],
  setup: StockSetup,
): { billed: bigint; shownIn: bigint } | null {
  const contents = buyingContents(product, setup);
  let billed = ZERO,
    shownIn: bigint | null = null;
  for (const line of lines) {
    const unit = line.quantity === null ? null : lineUnit(line.unit, product, setup);
    if (!unit) return null;
    const one = oneOf(unit, contents, setup.dimension, product.id);
    if (one === null) return null;
    // Quantities have at most 3 decimals; counts must come out whole.
    const top = BigInt(Math.round(line.quantity! * 1000)) * one;
    if (setup.dimension === 'count' && top % THOUSAND !== ZERO) return null;
    billed += divided(top, THOUSAND);
    shownIn ??= one;
  }
  return shownIn === null ? null : { billed, shownIn };
}

/** R4h: what the lines billed for a product counted in stock, in stock minor units, or null. */
export function billedMinor(
  product: ComparedProduct,
  lines: readonly InvoiceLineInput[],
  setup: StockSetup,
): bigint | null {
  return billedOf(product, lines, setup)?.billed ?? null;
}

function deliveryCheck(
  product: ComparedProduct,
  lines: readonly InvoiceLineInput[],
  arrived: bigint,
  setup?: StockSetup,
): InvoiceDeliveryCheck {
  if (!setup) return { kind: 'not_counted' };
  const found = billedOf(product, lines, setup);
  if (!found) return { kind: 'unit' };
  const { billed, shownIn } = found;
  // More than a thousandth over counts, so conversions rounding by a hair don't.
  const more = billed > arrived && (billed - arrived) * THOUSAND > billed;
  const shown = (minor: bigint) => Number(divided(minor * THOUSAND, shownIn)) / 1000;
  return { kind: 'checked', billed: shown(billed), arrived: shown(arrived), more };
}

/** Each matched product's price and delivery check, and the price changes to offer. */
export function compareInvoice(input: ComparisonInput): InvoiceComparison {
  const grouped = new Map<string, InvoiceLineInput[]>();
  for (const line of input.lines) {
    if (line.notStock || line.productId === null || line.productRemoved) continue;
    if (!input.products.has(line.productId)) continue;
    grouped.set(line.productId, [...(grouped.get(line.productId) ?? []), line]);
  }
  const products: InvoiceProductCheck[] = [...grouped].map(([id, lines]) => {
    const product = input.products.get(id)!,
      setup = input.stock.get(id);
    return {
      productId: id,
      productName: product.name,
      unit: product.unit,
      price: priceCheck(product, lines, setup),
      delivery: deliveryCheck(product, lines, input.arrived.get(id) ?? ZERO, setup),
    };
  });
  return {
    products,
    priceChanges: products.flatMap(({ productId, productName, unit, price }) =>
      price.kind === 'up' || price.kind === 'down' || price.kind === 'new'
        ? [{ productId, productName, unit, from: price.from, to: price.to }]
        : [],
    ),
    pricesUp: products.filter((check) => check.price.kind === 'up').length,
    billedMore: products.filter((check) => check.delivery.kind === 'checked' && check.delivery.more)
      .length,
  };
}

/** The time zone if this server knows it, else UTC. */
export function knownZone(zone: string | null | undefined): string {
  if (!zone || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(zone)) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

/** The day (YYYY-MM-DD) an instant falls on in a time zone, or null. */
export function dayIn(iso: string, zone: string): string | null {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
