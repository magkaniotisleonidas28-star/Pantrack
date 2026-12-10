import { z } from 'zod';

// R4b (decision 0017): what an invoice upload may hold. Shared by the screen and the server, so
// both refuse the same things. Answers carry no money fields: prices exist only in the page files.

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

function shiftDays(value: string, days: number) {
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
