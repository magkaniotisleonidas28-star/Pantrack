// What to buy, on the New order page (the owner's request, 2026-12-10): suggestions shown above
// the supplier lists, each with an amount, ready to add. Only orderable products (with a supplier,
// code and price) are offered.
//
// With exact stock, a product that is Out or Running low (the same rule as Stock, Home and the
// rows below) is suggested back up to its saved level, less what is already on the way, in whole
// order units; with no saved level, one. Without exact stock, the older purchasing plan's own
// amounts (`recommendation`) are used, unchanged.
import { recommendation, type InventoryRecord } from '@/lib/inventory';
import type { ManagedInventoryRecord } from '@/lib/inventory-management-contract';
import type { Product } from '@/lib/pantry';
import { stockState } from '@/lib/stock-status';

export type OrderSuggestion = {
  productId: string;
  name: string;
  supplier: string;
  unit: string;
  /** Order units to buy. */
  packs: number;
  /** Fewer than the shortfall because of storage room or shelf life. */
  limited: boolean;
};

const MAX_LINE = 999;
const byName = (a: OrderSuggestion, b: OrderSuggestion) =>
  a.supplier.localeCompare(b.supplier) || a.name.localeCompare(b.name);

/** Order units that bring stock back up to its level; null when nothing is needed. */
function packsToLevel(record: ManagedInventoryRecord, level: { minor: string } | null | undefined) {
  // Out with no level: one, unless some is already on the way.
  if (!level || !/^[1-9]\d*$/.test(level.minor))
    return BigInt(record.incoming.minor) > BigInt(0) ? null : 1;
  const need = BigInt(level.minor) - BigInt(record.onHand.minor) - BigInt(record.incoming.minor);
  if (need <= BigInt(0)) return null;
  const pack = record.purchase?.quantity.minor;
  if (!pack || !/^[1-9]\d*$/.test(pack)) return 1;
  const packs = (need + BigInt(pack) - BigInt(1)) / BigInt(pack);
  return packs > BigInt(MAX_LINE) ? MAX_LINE : Number(packs);
}

/** Suggestions from exact stock and each product's saved level. */
export function levelSuggestions(
  records: ManagedInventoryRecord[],
  levels: Record<string, { minor: string } | null | undefined>,
  orderable: Product[],
  now: number,
): OrderSuggestion[] {
  const products = new Map(orderable.map((p) => [p.id, p]));
  return records
    .flatMap((record) => {
      const product = products.get(record.productId);
      if (!product) return [];
      const state = stockState(record, levels[record.productId], now);
      if (state !== 'out' && state !== 'low') return [];
      const packs = packsToLevel(record, levels[record.productId]);
      if (packs === null) return [];
      return [
        {
          productId: product.id,
          name: product.name,
          supplier: product.supplier,
          unit: product.unit,
          packs,
          limited: false,
        },
      ];
    })
    .sort(byName);
}

/** Suggestions from the older purchasing plan, when exact stock isn't on. */
export function orderSuggestions(
  records: InventoryRecord[],
  orderable: Product[],
  now: number,
): OrderSuggestion[] {
  const products = new Map(orderable.map((p) => [p.id, p]));
  return records
    .flatMap((record) => {
      const product = products.get(record.productId);
      if (!product) return [];
      const plan = recommendation(record, now);
      if (plan.packs <= 0) return [];
      return [
        {
          productId: product.id,
          name: product.name,
          supplier: product.supplier,
          unit: product.unit,
          packs: plan.packs,
          limited: plan.limited,
        },
      ];
    })
    .sort(byName);
}

/** "2 cases", "1 bottle". */
export function suggestedAmount(s: Pick<OrderSuggestion, 'packs' | 'unit'>): string {
  const unit = s.unit.trim() || 'pack';
  if (s.packs === 1) return `1 ${unit}`;
  return `${s.packs} ${/(?:s|x|ch|sh)$/i.test(unit) ? unit + 'es' : unit + 's'}`;
}

/**
 * The order after adding suggestions: each suggested product gets at least the suggested amount;
 * anything already chosen above it is kept, and nothing else changes.
 */
export function withSuggestions(
  qty: Record<string, number>,
  suggestions: Array<Pick<OrderSuggestion, 'productId' | 'packs'>>,
): Record<string, number> {
  const next = { ...qty };
  for (const s of suggestions) next[s.productId] = Math.max(next[s.productId] ?? 0, s.packs);
  return next;
}
