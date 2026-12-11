// The first step of adding a product (the owner's request, 2026-12-10): no filled-in words to
// delete, the order unit as taps guessed from the name, the category from a list, and pack size
// and order unit on one "How does it come?" line. Only the name, supplier and how it comes are
// required; the supplier code, price and link can wait.
import type { Product } from '@/lib/pantry';
import { guessPackaging } from '@/lib/unit-preferences';

/** The order units offered as taps; anything else is typed with "Other". */
export const ORDER_UNITS = ['case', 'bottle', 'carton', 'bag', 'box', 'jar', 'pack', 'sleeve'];

export const CATEGORY_SUGGESTIONS = [
  'Coffee & tea',
  'Milk & dairy',
  'Syrups & sauces',
  'Food',
  'Cups & lids',
  'Paper & cleaning',
  'Other',
];

/** What one order unit usually holds, as a grey example (never a value). */
const PACK_HINTS: Record<string, string> = {
  case: 'e.g. 6 × 1 gal',
  bottle: 'e.g. 750 mL',
  carton: 'e.g. 64 fl oz',
  bag: 'e.g. 5 lb',
  box: 'e.g. 1 lb',
  jar: 'e.g. 400 g',
  pack: 'e.g. 500 napkins',
  sleeve: 'e.g. 50 cups',
};

/** The order unit a name suggests ("Vanilla syrup" → bottle), or null. */
export function guessOrderUnit(name: string): string | null {
  const container = guessPackaging(name)?.container;
  return container && ORDER_UNITS.includes(container) ? container : null;
}

export function packHint(unit: string): string {
  return PACK_HINTS[unit] ?? 'e.g. 6 × 1 gal';
}

/** The categories to pick from: the café's own first, then the usual ones, no repeats. */
export function categoryChoices(used: string[]): string[] {
  const seen = new Map<string, string>();
  for (const name of [...used, ...CATEGORY_SUGGESTIONS]) {
    const clean = name?.trim();
    if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
  }
  const other = seen.get('other');
  seen.delete('other');
  return [...[...seen.values()].sort((a, b) => a.localeCompare(b)), ...(other ? [other] : [])];
}

/**
 * What the form saves: words trimmed, no category means "Other", and a blank price means the
 * price isn't known yet (not $0). Returns the first missing required answer instead, if any.
 */
export function readyProduct(
  product: Product,
  priceText: string,
): { product: Product } | { missing: string } {
  const name = product.name.trim(),
    supplier = product.supplier.trim(),
    unit = product.unit.trim(),
    pack = product.pack.trim();
  if (!name) return { missing: 'Enter the product’s name.' };
  if (!supplier) return { missing: 'Choose a supplier.' };
  if (!unit) return { missing: 'Choose how it comes: a case, bottle, bag…' };
  if (!pack) return { missing: `Enter what one ${unit} holds.` };
  const url = product.url.trim();
  if (url && !/^https?:\/\/[^\s/]+\.[^\s]+$/.test(url))
    return { missing: 'Enter the link as it appears in your browser, starting with https://' };
  const price = priceText.trim();
  if (price && !/^\d{1,5}(?:\.\d{1,2})?$/.test(price))
    return { missing: 'Enter the price in dollars, such as 12.50.' };
  return {
    product: {
      ...product,
      name,
      supplier,
      unit,
      pack,
      sku: product.sku.trim(),
      url,
      category: product.category.trim() || 'Other',
      price: price ? Math.round(Number(price) * 100) : 0,
      priceKnown: !!price,
    },
  };
}
