import { z } from 'zod';

// R4b–R4e (decision 0017): what an invoice upload and its lines may hold, how they compare with
// the café's prices and deliveries, and the monthly cap on reading them. Shared by the screen and the server, so both
// refuse and flag the same things. Invoices are the one place Staff see prices (decision 0017,
// 3): their lines and totals, never the catalog's prices (so no comparison for Staff).

/** Longest side of an invoice photo: small print stays readable (waste photos use 1568). */
export const INVOICE_PHOTO_MAX_SIDE = 2400;
/** Largest invoice photo after it is prepared on the device. */
export const INVOICE_PHOTO_MAX_BYTES = 1_500_000;
/** One photo per page. */
export const INVOICE_MAX_PHOTOS = 8;
/** One PDF file, as the supplier sent it. */
export const INVOICE_PDF_MAX_BYTES = 10_000_000;
export const INVOICE_SUPPLIER_MAX = 120;
/** How far back a delivery day may be. */
export const INVOICE_DAYS_BACK = 400;
/** Kept this many years from the delivery day, then removed (R4f). */
export const INVOICE_KEEP_YEARS = 7;
export const INVOICE_PAGE_SIZE = 30;

export type InvoiceFileKind = 'photos' | 'pdf';
export type InvoiceMediaType = 'image/jpeg' | 'application/pdf';
export type InvoiceLevel = 'staff' | 'manager' | 'owner';

export type InvoicePage = { page: number; mediaType: InvoiceMediaType; bytes: number };
export type InvoiceSummary = {
  id: string;
  supplier: string;
  deliveredOn: string;
  keepUntil: string;
  kind: InvoiceFileKind;
  pages: InvoicePage[];
  status: 'unconfirmed' | 'confirmed' | 'removed';
  addedAt: string;
  addedLevel: InvoiceLevel;
  /** The invoice total in cents from the latest saved lines; null before lines are saved (R4c). */
  invoiceTotal: number | null;
};
export type InvoiceList = {
  invoices: InvoiceSummary[];
  more: boolean;
  /** Names only, for choosing the supplier: from products, the supplier list and past invoices. */
  suppliers: string[];
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const base64 = z
  .string()
  .min(4)
  .max(Math.ceil(INVOICE_PDF_MAX_BYTES / 3) * 4 + 4);
export const invoiceAddRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('add'),
    operationId: z.string().uuid(),
    supplier: z.string().trim().min(1).max(INVOICE_SUPPLIER_MAX),
    deliveredOn: day,
    files: z
      .array(
        z.object({ mediaType: z.enum(['image/jpeg', 'application/pdf']), data: base64 }).strict(),
      )
      .min(1)
      .max(INVOICE_MAX_PHOTOS),
  })
  .strict();
export const invoiceRemoveRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('remove'),
    invoiceId: z.string().uuid(),
  })
  .strict();
export type InvoiceAddRequest = z.infer<typeof invoiceAddRequest>;

/** A real calendar day as YYYY-MM-DD, or null. */
export function calendarDay(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

export function shiftDays(value: string, days: number) {
  const date = new Date(value + 'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The delivery day must not be in the future or more than INVOICE_DAYS_BACK ago. "Today" is the
 * server's UTC day, give or take one day for the café's own time zone.
 */
export function deliveryDayAllowed(value: string, now: Date): boolean {
  const today = now.toISOString().slice(0, 10);
  return (
    calendarDay(value) !== null &&
    value <= shiftDays(today, 1) &&
    value >= shiftDays(today, -INVOICE_DAYS_BACK)
  );
}

/** The delivery day plus seven years; 29 February becomes 28 February. */
export function keepUntil(deliveredOn: string): string {
  const [year, month, dayOfMonth] = deliveredOn.split('-').map(Number);
  const target = year + INVOICE_KEEP_YEARS;
  const last = new Date(Date.UTC(target, month, 0)).getUTCDate();
  return `${target}-${String(month).padStart(2, '0')}-${String(Math.min(dayOfMonth, last)).padStart(2, '0')}`;
}

/** A PDF is checked by its first bytes, never by its name. */
export function looksLikePdf(bytes: Uint8Array) {
  return (
    bytes.length > 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

/**
 * The JPEG without its hidden details: Exif and XMP (where cameras put location), other
 * application blocks and comments are dropped; the picture, its JFIF header, colour profile and
 * Adobe colour block are kept. Photos are already re-saved on the device; this makes sure no
 * location is stored even if a browser kept some. Null when the bytes are not a readable JPEG.
 */
export function jpegWithoutMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 2 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    // Start of scan: the picture itself, kept to the end.
    if (marker === 0xda) {
      kept.push(bytes.subarray(at));
      const out = new Uint8Array(kept.reduce((n, part) => n + part.length, 0));
      let offset = 0;
      for (const part of kept) {
        out.set(part, offset);
        offset += part.length;
      }
      return out;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > bytes.length) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2 || at + 2 + length > bytes.length) return null;
    const hidden =
      marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee);
    if (!hidden) kept.push(bytes.subarray(at, at + 2 + length));
    at += 2 + length;
  }
  return null;
}

// --- R4c: lines, readings and confirming.

/** Lines on one invoice. */
export const INVOICE_MAX_LINES = 60;
export const INVOICE_LINE_TEXT_MAX = 200;
export const INVOICE_UNIT_MAX = 30;
/** The largest amount on a line or invoice, in cents ($1,000,000). */
export const INVOICE_MONEY_MAX = 100_000_000;
export const INVOICE_QUANTITY_MAX = 100_000;
/** A line "adds up" when quantity × price is within a cent of its total (suppliers round differently). */
export const INVOICE_LINE_TOLERANCE = 1;

/**
 * One line as a person saves it. Money is in whole cents. A line is matched to one of the café's
 * products, marked "not stock" (a fee, tax or deposit), or neither yet (a different item).
 */
export type InvoiceLineInput = {
  description: string;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  lineTotal: number;
  productId: string | null;
  notStock: boolean;
};
/** A saved or read line: the product's name as it was, and whether it has since been removed. */
export type InvoiceLine = InvoiceLineInput & {
  productName: string | null;
  productRemoved?: boolean;
};
export type InvoiceLines = { invoiceTotal: number; lines: InvoiceLine[] };
export type SavedInvoiceLines = InvoiceLines & {
  version: number;
  source: 'typed' | 'reader';
  savedAt: string;
  savedLevel: 'manager' | 'owner';
};
export type InvoiceReading = InvoiceLines & { readingId: string; reader: string };
export type InvoiceConfirmation = {
  lineVersion: number;
  addsUp: boolean;
  /** Products billed for more than arrived when it was confirmed; null before R4d. */
  billedMore: number | null;
  confirmedAt: string;
  confirmedLevel: 'manager' | 'owner';
  /** For managers and the owner: the prices confirming changed. */
  priceChanges?: InvoicePriceChange[];
};
/** A product a line can be matched to: names only, never the catalog's price. */
export type InvoiceProductChoice = { id: string; name: string; unit: string; supplier: string };
export type InvoiceDetail = {
  invoice: InvoiceSummary;
  lines: SavedInvoiceLines | null;
  confirmation: InvoiceConfirmation | null;
  /** For managers and the owner: the café's products to match lines to. */
  products?: InvoiceProductChoice[];
  /** Whether a reader can fill in the lines: one is set up and this month's cap has room (R4e). */
  canRead?: boolean;
  /** A reader is set up, but this month's $10 is used (R4e). */
  readingLimitReached?: boolean;
  /** Before lines are saved: the latest reading, to check without paying to read again (R4e). */
  latestReading?: InvoiceReading | null;
  /** For managers and the owner, before confirming: the lines against prices and deliveries. */
  comparison?: InvoiceComparison;
  /** For managers and the owner, once confirmed and stock is counted: what to add to stock (R4h). */
  stock?: InvoiceStockOffer;
};

// --- R4d: comparing with the café's prices and that day's deliveries.

/** The highest price a product can have, in cents (the product save's limit). */
export const PRODUCT_PRICE_MAX = 10_000_000;

/** A price confirming offers to change, per the product's buying unit ("per case"). */
export type InvoicePriceChange = {
  productId: string;
  productName: string;
  /** The product's buying unit. */
  unit: string;
  /** The café's price before; null when it had none. */
  from: number | null;
  to: number;
};
/**
 * The invoice's price for one product, per its buying unit. `unit`: a line's unit can't be turned
 * into the buying unit; `two_prices`: its lines disagree; `none`: no price to compare.
 */
export type InvoicePriceCheck =
  | { kind: 'same' | 'up' | 'down' | 'new'; from: number | null; to: number }
  | { kind: 'unit' | 'two_prices' | 'none' };
/**
 * What was billed against what arrived that day, in the first line's unit. `not_counted`: the
 * product isn't counted in stock, so it isn't checked (owner, 2026-12-10); `unit`: a line's unit
 * can't be turned into stock.
 */
export type InvoiceDeliveryCheck =
  | { kind: 'checked'; billed: number; arrived: number; more: boolean }
  | { kind: 'not_counted' | 'unit' };
export type InvoiceProductCheck = {
  productId: string;
  productName: string;
  unit: string;
  price: InvoicePriceCheck;
  delivery: InvoiceDeliveryCheck;
};
export type InvoiceComparison = {
  /** One per matched product, in the order the lines first name them. */
  products: InvoiceProductCheck[];
  /** Every price that differs, all offered ticked (decision 0017, 6). */
  priceChanges: InvoicePriceChange[];
  pricesUp: number;
  billedMore: number;
};

const cents = z.number().int().min(-INVOICE_MONEY_MAX).max(INVOICE_MONEY_MAX);
const quantity = z
  .number()
  .positive()
  .max(INVOICE_QUANTITY_MAX)
  .refine(
    (value) => Math.abs(Math.round(value * 1000) - value * 1000) < 1e-6,
    'At most 3 decimals',
  );
const lineInput = z
  .object({
    description: z.string().trim().min(1).max(INVOICE_LINE_TEXT_MAX),
    quantity: quantity.nullable(),
    unit: z.string().trim().max(INVOICE_UNIT_MAX).nullable(),
    unitPrice: cents.nullable(),
    lineTotal: cents,
    productId: z.string().min(1).max(200).nullable(),
    notStock: z.boolean(),
  })
  .strict();
export const invoiceLinesRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('lines'),
    operationId: z.string().uuid(),
    invoiceId: z.string().uuid(),
    /** The version these lines replace (0 for the first save), so two people can't overwrite each other. */
    baseVersion: z.number().int().min(0).max(10_000),
    readingId: z.string().uuid().nullable(),
    invoiceTotal: cents,
    lines: z.array(lineInput).min(1).max(INVOICE_MAX_LINES),
    /** The café's time zone (the device's), for the comparison sent back (R4d). */
    timeZone: z.string().min(1).max(64).default('UTC'),
  })
  .strict();
export const invoiceReadRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('read'),
    operationId: z.string().uuid(),
    invoiceId: z.string().uuid(),
  })
  .strict();
export const invoiceConfirmRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('confirm'),
    operationId: z.string().uuid(),
    invoiceId: z.string().uuid(),
    lineVersion: z.number().int().min(1).max(10_000),
    /** Confirm even though it doesn't add up or was billed for more than arrived. */
    anyway: z.boolean(),
    /** The ticked price changes, as they were shown; any change since is refused. */
    prices: z
      .array(
        z
          .object({
            productId: z.string().min(1).max(200),
            from: z.number().int().min(0).max(PRODUCT_PRICE_MAX).nullable(),
            to: z.number().int().min(1).max(PRODUCT_PRICE_MAX),
          })
          .strict(),
      )
      .max(INVOICE_MAX_LINES)
      .default([]),
    /** The café's time zone (the device's), to find that day's deliveries. */
    timeZone: z.string().min(1).max(64).default('UTC'),
  })
  .strict();
export type InvoiceLinesRequest = z.infer<typeof invoiceLinesRequest>;
export type InvoiceConfirmRequest = z.infer<typeof invoiceConfirmRequest>;

// --- R4h: adding what arrived to stock from a confirmed invoice (the owner's choice, 2026-12-10).

/**
 * One product on a confirmed invoice that is counted in stock:
 * - `ready`: its lines come to a whole number of buying units, filled in to check and add;
 * - `added`: added to stock from this invoice;
 * - `recorded`: a delivery of it was already recorded that day, so it isn't counted twice;
 * - `counted`: counted since that day, and the count already includes it;
 * - `unit`: its lines don't come to whole buying units; it's added from Stock.
 */
export type InvoiceStockItem = {
  productId: string;
  productName: string;
  status: 'ready' | 'added' | 'recorded' | 'counted' | 'unit';
  /** Whole buying units the lines come to; null when they don't. */
  packages: number | null;
  /** The buying unit ("case"). */
  unitLabel: string;
  /** The use-by day the delivery gets, for a product that keeps for N days. */
  useBy: string | null;
};
export type InvoiceStockOffer = {
  /** The invoice's day, which the deliveries are dated on. */
  deliveredOn: string;
  items: InvoiceStockItem[];
};
/** The most buying units one product can be added with from an invoice. */
export const INVOICE_STOCK_MAX_PACKAGES = 10_000;
export const invoiceStockRequest = z
  .object({
    companyId: z.string().min(1).max(200),
    action: z.literal('stock'),
    invoiceId: z.string().uuid(),
    /** The ticked products, with the buying units the person checked. */
    items: z
      .array(
        z
          .object({
            productId: z.string().min(1).max(200),
            packages: z.number().int().min(1).max(INVOICE_STOCK_MAX_PACKAGES),
          })
          .strict(),
      )
      .min(1)
      .max(INVOICE_MAX_LINES),
    /** The café's time zone (the device's), to date the deliveries on the invoice's day. */
    timeZone: z.string().min(1).max(64).default('UTC'),
  })
  .strict();
export type InvoiceStockRequest = z.infer<typeof invoiceStockRequest>;

/** Halves round away from zero, as on a till. */
function roundHalfAway(value: number) {
  return Math.sign(value) * Math.round(Math.abs(value));
}

/** Quantity × unit price in whole cents, worked out in thousandths so 2.5 × $3.99 is exact. */
export function lineAmount(quantity: number, unitPrice: number) {
  return roundHalfAway((Math.round(quantity * 1000) * unitPrice) / 1000);
}

export type LineCheck = {
  /** Null when the line has no quantity or no price to check. */
  addsUp: boolean | null;
  /** Quantity × price, when both are there. */
  expected: number | null;
  /** Not matched to a product (or its product was removed), and not marked "not stock". */
  different: boolean;
};
export type InvoiceChecks = {
  lines: LineCheck[];
  linesTotal: number;
  /** The lines add up to the invoice total, to the cent. */
  totalAddsUp: boolean;
  /** Every checkable line and the total add up. */
  addsUp: boolean;
  differentItems: number;
};

/** The two flags R4c shows: "Doesn't add up" and "Different item". */
export function invoiceChecks(data: {
  invoiceTotal: number;
  lines: (InvoiceLineInput & { productRemoved?: boolean })[];
}): InvoiceChecks {
  const lines = data.lines.map((line): LineCheck => {
    const expected =
      line.quantity !== null && line.unitPrice !== null
        ? lineAmount(line.quantity, line.unitPrice)
        : null;
    return {
      expected,
      addsUp:
        expected === null ? null : Math.abs(expected - line.lineTotal) <= INVOICE_LINE_TOLERANCE,
      different: !line.notStock && (line.productId === null || line.productRemoved === true),
    };
  });
  const linesTotal = data.lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const totalAddsUp = linesTotal === data.invoiceTotal;
  return {
    lines,
    linesTotal,
    totalAddsUp,
    addsUp: totalAddsUp && lines.every((line) => line.addsUp !== false),
    differentItems: lines.filter((line) => line.different).length,
  };
}

/** "$1,234.50" from cents. */
export function formatCents(value: number) {
  const sign = value < 0 ? '−' : '';
  const abs = Math.abs(value);
  return `${sign}$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
}

/** Cents from what a person typed ("12", "12.5", "$1,234.50", "-3.00"); null when it isn't money. */
export function parseCents(text: string): number | null {
  const clean = text.replace(/[\s$,]/g, '').replace(/^−/, '-');
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return null;
  const negative = clean.startsWith('-');
  const [whole, fraction = ''] = clean.replace('-', '').split('.');
  const value = Number(whole || '0') * 100 + Number((fraction + '00').slice(0, 2));
  if (!Number.isSafeInteger(value) || value > INVOICE_MONEY_MAX) return null;
  return negative ? -value : value;
}

/** A quantity from what a person typed: more than 0, at most 3 decimals; null otherwise. */
export function parseQuantity(text: string): number | null {
  const clean = text.replace(/[\s,]/g, '');
  if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 && value <= INVOICE_QUANTITY_MAX ? value : null;
}

// --- R4e: the monthly cap on reading invoices (decision 0017, 5; on whenever a reader is set up).

/** What reading invoices may cost each café a month: $10, in millionths of a dollar. */
export const INVOICE_READING_CAP_MICRO_USD = 10_000_000;
/**
 * Held against the cap while an invoice is read, and kept if the reading fails (it may have been
 * billed). A real reader must keep each reading under it.
 */
export const INVOICE_READING_RESERVE_MICRO_USD = 100_000;

/** The cap starts again on the first of each calendar month, UTC. */
export function readingMonthStart(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** This month's reading spending, for the server's checks; never shown in the app (owner, 2026-12-10). */
export type InvoiceReadingUsage = {
  /** A reader is set up on this server. */
  connected: boolean;
  spentMicroUsd: number;
  capMicroUsd: number;
  /** Another reading would pass the cap. */
  limitReached: boolean;
  monthStart: string;
};
