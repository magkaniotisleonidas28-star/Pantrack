import type { CuratedUnitId } from './inventory-quantities';
export type Product = {
  id: string;
  name: string;
  supplier: string;
  sku: string;
  pack: string;
  unit: string;
  price: number;
  priceKnown?: boolean;
  category: string;
  url: string;
  sample: boolean;
  /** How much one order unit holds, said once when the pack can't be read (costs, C1). */
  contents?: { amount: string; unitId: CuratedUnitId };
  /** How many days a delivery keeps; each delivery then gets a use-by date (R3b). */
  keepsForDays?: number;
  /** Set when the product was removed; it stays for history and can be restored. */
  removedAt?: string;
  removedBy?: string;
};

export type Order = {
  id: string;
  created: string;
  status: string;
  items: (Product & { quantity: number })[];
  total: number;
};

export const suppliers = [
  { name: 'Northline Dairy', minimum: 100, note: 'Dairy & chilled goods' },
  { name: 'Borough Coffee Co.', minimum: 75, note: 'Coffee & pantry' },
  { name: 'Service Supply', minimum: 100, note: 'Packaging & essentials' },
];
const rows = [
  ['Whole milk', 'Northline Dairy', 'ND-104', '4 × 1 gallon', 'case', 2400, 'Dairy'],
  ['Oat milk · barista', 'Northline Dairy', 'ND-218', '12 × 32 fl oz', 'case', 3850, 'Dairy'],
  ['Heavy cream', 'Northline Dairy', 'ND-130', '12 × 1 quart', 'case', 5400, 'Dairy'],
  ['Unsalted butter', 'Northline Dairy', 'ND-302', '36 × 1 lb', 'case', 10800, 'Dairy'],
  [
    'House espresso blend',
    'Borough Coffee Co.',
    'BC-501',
    '5 lb bag',
    'bag',
    6200,
    'Coffee & pantry',
  ],
  ['Decaf espresso', 'Borough Coffee Co.', 'BC-508', '5 lb bag', 'bag', 6800, 'Coffee & pantry'],
  ['Vanilla syrup', 'Borough Coffee Co.', 'BC-620', '6 × 750 ml', 'case', 4800, 'Coffee & pantry'],
  ['Granulated sugar', 'Borough Coffee Co.', 'BC-710', '25 lb bag', 'bag', 2100, 'Coffee & pantry'],
  ['12 oz hot cups', 'Service Supply', 'SS-120', '1,000 cups', 'case', 7400, 'Packaging'],
  ['12 oz sip lids', 'Service Supply', 'SS-121', '1,000 lids', 'case', 4200, 'Packaging'],
  ['Kraft napkins', 'Service Supply', 'SS-310', '4,000 napkins', 'case', 3200, 'Packaging'],
  ['Pastry bags', 'Service Supply', 'SS-410', '500 bags', 'case', 2800, 'Packaging'],
];
export const samples: Product[] = rows.map((r, i) => ({
  id: 'sample-' + i,
  name: String(r[0]),
  supplier: String(r[1]),
  sku: String(r[2]),
  pack: String(r[3]),
  unit: String(r[4]),
  price: Number(r[5]),
  category: String(r[6]),
  url: '',
  sample: true,
}));
export const money = (c: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
