import {
  INVOICE_LINE_TEXT_MAX,
  INVOICE_MAX_LINES,
  INVOICE_MONEY_MAX,
  INVOICE_QUANTITY_MAX,
  INVOICE_UNIT_MAX,
  type InvoiceLine,
  type InvoiceLines,
} from './supplier-invoice-contract';

// R4c (decision 0017): a reader proposes an invoice's lines; a person checks and saves them. A
// reading is never saved as lines on its own. Whatever a reader returns is treated as untrusted
// text: a line may only point at one of the café's own products, and anything else is left
// unmatched for a person ("Pantrack never guesses"). A reading runs only while the café's month
// has room under the $10 cap (R4e); each reader reports what its reading cost.

export type ReaderProduct = {
  id: string;
  name: string;
  unit: string;
  supplier: string;
  /** The catalog's price in cents, when known: the fake uses it to write believable lines. */
  price: number | null;
};
export type ReaderInput = {
  supplier: string;
  deliveredOn: string;
  kind: 'photos' | 'pdf';
  pageCount: number;
  products: ReaderProduct[];
  /** The page files, loaded only by a reader that looks at them. */
  pages(): Promise<{ mediaType: string; bytes: Uint8Array }[]>;
};
/**
 * Thrown by a reader that refuses before sending anything (a file it can't read, or a reading
 * that could cost more than its reserve): nothing was billed, so the reading costs nothing.
 */
export class ReaderNotSent extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'ReaderNotSent';
  }
}

/** What a reader returns: an untrusted proposal, checked before anyone sees it, and its cost. */
export type ReaderOutput = {
  proposal: unknown;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** What this reading cost, in millionths of a US dollar. */
  costMicroUsd: number;
};
export interface InvoiceReader {
  /** Recorded with each reading, such as "fake". */
  readonly name: string;
  read(input: ReaderInput): Promise<ReaderOutput>;
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const money = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= INVOICE_MONEY_MAX
    ? value
    : null;
const amount = (value: unknown) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value > 0 &&
  value <= INVOICE_QUANTITY_MAX &&
  Math.abs(Math.round(value * 1000) - value * 1000) < 1e-6
    ? value
    : null;

/**
 * Keeps only what a reader may propose: up to INVOICE_MAX_LINES lines with a description and a
 * total, quantities and prices in range, and a product only when it is one of the café's own.
 * Lines are never marked "not stock" by a reader; a person does that.
 */
export function checkedReading(raw: unknown, products: ReaderProduct[]): InvoiceLines {
  const byId = new Map(products.map((product) => [product.id, product]));
  const source = (raw ?? {}) as { invoiceTotal?: unknown; lines?: unknown };
  const lines: InvoiceLine[] = [];
  for (const item of Array.isArray(source.lines) ? source.lines : []) {
    if (lines.length >= INVOICE_MAX_LINES) break;
    const line = (item ?? {}) as Record<string, unknown>;
    const description = text(line.description, INVOICE_LINE_TEXT_MAX);
    const lineTotal = money(line.lineTotal);
    if (!description || lineTotal === null) continue;
    const product = typeof line.productId === 'string' ? byId.get(line.productId) : undefined;
    const quantity = amount(line.quantity);
    const unitPrice = money(line.unitPrice);
    lines.push({
      description,
      quantity,
      unit: text(line.unit, INVOICE_UNIT_MAX) || null,
      unitPrice: quantity === null ? null : unitPrice,
      lineTotal,
      // A product line needs a quantity; without one it is left for a person to match.
      productId: product && quantity !== null ? product.id : null,
      productName: product && quantity !== null ? product.name : null,
      notStock: false,
    });
  }
  const invoiceTotal =
    money(source.invoiceTotal) ?? lines.reduce((sum, line) => sum + line.lineTotal, 0);
  return { invoiceTotal, lines };
}

/**
 * The offline reader for local development and tests: it never looks at the pages or leaves
 * this machine. It writes lines for up to three of the invoice supplier's products (any three
 * when none are that supplier's), by name, at their catalog price, plus a delivery fee it can't
 * match, so every flag can be seen. Local example invoices are drawn from these same lines.
 */
export const FAKE_READER_QUANTITIES = [6, 4, 2];
export const FAKE_READER_FEE = 500;
export const fakeInvoiceReader: InvoiceReader = {
  name: 'fake',
  async read(input) {
    const supplier = input.supplier.toLowerCase();
    const own = input.products.filter((product) => product.supplier.toLowerCase() === supplier);
    const chosen = [...(own.length ? own : input.products)]
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, FAKE_READER_QUANTITIES.length);
    const lines = chosen.map((product, index) => {
      const quantity = FAKE_READER_QUANTITIES[index];
      const unitPrice = product.price && product.price > 0 ? product.price : 1000;
      return {
        description: product.name,
        quantity,
        unit: product.unit,
        unitPrice,
        lineTotal: quantity * unitPrice,
        productId: product.id,
      };
    });
    lines.push({
      description: 'Delivery fee',
      quantity: 1,
      unit: '',
      unitPrice: FAKE_READER_FEE,
      lineTotal: FAKE_READER_FEE,
      productId: '',
    });
    return {
      proposal: { invoiceTotal: lines.reduce((sum, line) => sum + line.lineTotal, 0), lines },
      provider: 'fake',
      model: 'fake',
      inputTokens: 0,
      outputTokens: 0,
      costMicroUsd: 0,
    };
  },
};
