import { documentByteDigest } from './document-byte-digest';
import { invoiceObjectKey, InvoiceStorageError, type InvoiceObjects } from './invoice-files';
import {
  deliveryDayAllowed,
  INVOICE_PAGE_SIZE,
  INVOICE_PDF_MAX_BYTES,
  INVOICE_PHOTO_MAX_BYTES,
  INVOICE_SUPPLIER_MAX,
  jpegWithoutMetadata,
  keepUntil,
  looksLikePdf,
  type InvoiceAddRequest,
  type InvoiceFileKind,
  type InvoiceLevel,
  type InvoiceList,
  type InvoiceMediaType,
  type InvoiceSummary,
} from './supplier-invoice-contract';

// R4b (decision 0017): every level adds and sees the café's supplier invoices; managers and the
// owner remove an unconfirmed one added by mistake (the route checks levels). Files go to
// private storage first, then one D1 batch records the invoice and its pages, so an invoice
// never points at a missing file. The client's operation id is the invoice id: sending the
// same upload again returns the same invoice.

export type InvoiceErrorCode =
  | 'invalid_request'
  | 'too_large'
  | 'conflict'
  | 'missing'
  | 'storage_unavailable'
  // R4c: confirming and reading.
  | 'different_items'
  | 'doesnt_add_up'
  | 'reader_unavailable'
  | 'reader_failed'
  // R4d: billed for more than arrived (needs "anyway"); a ticked price no longer matches.
  | 'billed_more'
  | 'prices_changed'
  // R4e: this month's $10 for reading is used.
  | 'cap_reached';
export class InvoiceError extends Error {
  constructor(
    public readonly code: InvoiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'InvoiceError';
  }
}
const fail = (code: InvoiceErrorCode, message: string): never => {
  throw new InvoiceError(code, message);
};

export type InvoiceActor = { userId: string; level: InvoiceLevel; deviceId?: string | null };

type InvoiceRow = {
  id: string;
  supplier_name: string;
  delivered_on: string;
  keep_until: string;
  file_kind: InvoiceFileKind;
  fingerprint: string;
  status: InvoiceSummary['status'];
  added_at: string;
  added_level: InvoiceLevel;
  files_removed_at: string | null;
  invoice_total: number | null;
};
type FileRow = {
  invoice_id: string;
  page: number;
  sha256: string;
  media_type: InvoiceMediaType;
  byte_size: number;
  object_key: string;
};
// The invoice total comes from the latest saved lines (R4c), when there are any.
const INVOICE_COLUMNS = `id,supplier_name,delivered_on,keep_until,file_kind,fingerprint,status,added_at,added_level,files_removed_at,
  (SELECT json_extract(v.data_json,'$.invoiceTotal') FROM supplier_invoice_line_versions v
    WHERE v.company_id=supplier_invoices.company_id AND v.invoice_id=supplier_invoices.id
    ORDER BY v.version DESC LIMIT 1) AS invoice_total`;

function decode(data: string): Uint8Array {
  let binary: string;
  try {
    binary = atob(data);
  } catch {
    return fail('invalid_request', 'This file could not be read. Choose it again.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Spaces tidied, so "Northline  Dairy " and "Northline Dairy" are one supplier. */
export function supplierName(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, INVOICE_SUPPLIER_MAX);
}

function summary(row: InvoiceRow, files: FileRow[]): InvoiceSummary {
  return {
    id: row.id,
    supplier: row.supplier_name,
    deliveredOn: row.delivered_on,
    keepUntil: row.keep_until,
    kind: row.file_kind,
    pages: files
      .filter((file) => file.invoice_id === row.id)
      .sort((a, b) => a.page - b.page)
      .map((file) => ({ page: file.page, mediaType: file.media_type, bytes: file.byte_size })),
    status: row.status,
    addedAt: row.added_at,
    addedLevel: row.added_level,
    invoiceTotal: typeof row.invoice_total === 'number' ? row.invoice_total : null,
  };
}

export class D1SupplierInvoices {
  constructor(
    private readonly db: D1Database,
    private readonly objects: InvoiceObjects | null,
    private readonly options: { clock?: { now(): Date } } = {},
  ) {}
  private now() {
    return this.options.clock?.now() ?? new Date();
  }
  private storage() {
    return this.objects ?? fail('storage_unavailable', 'Invoice storage is not set up.');
  }
  private async row(companyId: string, invoiceId: string) {
    return this.db
      .prepare(`SELECT ${INVOICE_COLUMNS} FROM supplier_invoices WHERE company_id=? AND id=?`)
      .bind(companyId, invoiceId)
      .first<InvoiceRow>();
  }
  private async files(companyId: string, ids: string[]) {
    if (!ids.length) return [];
    return (
      await this.db
        .prepare(
          `SELECT invoice_id,page,sha256,media_type,byte_size,object_key FROM supplier_invoice_files
            WHERE company_id=? AND invoice_id IN (${ids.map(() => '?').join(',')})`,
        )
        .bind(companyId, ...ids)
        .all<FileRow>()
    ).results;
  }
  /** One invoice of the café, or null. */
  async get(companyId: string, invoiceId: string): Promise<InvoiceSummary | null> {
    const row = await this.row(companyId, invoiceId);
    return row ? summary(row, await this.files(companyId, [row.id])) : null;
  }

  /** How many invoices wait for a manager or the owner to check and confirm (R4c). */
  async toCheck(companyId: string): Promise<number> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM supplier_invoices WHERE company_id=? AND status='unconfirmed'`,
      )
      .bind(companyId)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** The café's invoices, newest delivery first, with the supplier names to choose from. */
  async list(companyId: string, offset = 0): Promise<InvoiceList> {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000)
      fail('invalid_request', 'Invalid page.');
    const rows = (
      await this.db
        .prepare(
          `SELECT ${INVOICE_COLUMNS} FROM supplier_invoices WHERE company_id=? AND status IN ('unconfirmed','confirmed')
            ORDER BY delivered_on DESC,added_at DESC,id DESC LIMIT ? OFFSET ?`,
        )
        .bind(companyId, INVOICE_PAGE_SIZE + 1, offset)
        .all<InvoiceRow>()
    ).results;
    const shown = rows.slice(0, INVOICE_PAGE_SIZE);
    const files = await this.files(
      companyId,
      shown.map((row) => row.id),
    );
    return {
      invoices: shown.map((row) => summary(row, files)),
      more: rows.length > INVOICE_PAGE_SIZE,
      suppliers: await this.supplierNames(companyId),
    };
  }

  /**
   * Names only, so Staff can choose a supplier without seeing prices: the suppliers on the café's
   * products, its supplier list and its earlier invoices.
   */
  async supplierNames(companyId: string): Promise<string[]> {
    const rows = (
      await this.db
        .prepare(
          `SELECT json_extract(data,'$.supplier') AS name FROM products
              WHERE owner=? AND json_extract(data,'$.removedAt') IS NULL
            UNION SELECT name FROM purchasing_suppliers WHERE company_id=? AND status='active'
            UNION SELECT supplier_name FROM supplier_invoices WHERE company_id=? AND status!='removed'`,
        )
        .bind(companyId, companyId, companyId)
        .all<{ name: unknown }>()
    ).results;
    const names = new Map<string, string>();
    for (const { name } of rows) {
      if (typeof name !== 'string') continue;
      const clean = supplierName(name);
      if (clean && !names.has(clean.toLowerCase())) names.set(clean.toLowerCase(), clean);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b)).slice(0, 200);
  }

  async add(
    input: InvoiceAddRequest,
    actor: InvoiceActor,
  ): Promise<{ invoice: InvoiceSummary; replayed: boolean }> {
    const supplier = supplierName(input.supplier);
    if (!supplier) fail('invalid_request', 'Choose the supplier.');
    if (!deliveryDayAllowed(input.deliveredOn, this.now()))
      fail('invalid_request', 'Choose the day it was delivered.');
    const pdf = input.files.some((file) => file.mediaType === 'application/pdf');
    if (pdf && input.files.length !== 1)
      fail('invalid_request', 'A PDF goes on its own, without photos.');
    const kind: InvoiceFileKind = pdf ? 'pdf' : 'photos';
    const files: { bytes: Uint8Array; mediaType: InvoiceMediaType; sha256: string }[] = [];
    for (const file of input.files) {
      let bytes = decode(file.data);
      if (file.mediaType === 'application/pdf') {
        if (bytes.byteLength > INVOICE_PDF_MAX_BYTES)
          fail('too_large', 'This PDF is over 10 MB. Ask the supplier for a smaller copy.');
        if (!looksLikePdf(bytes)) fail('invalid_request', 'This file is not a PDF.');
      } else {
        if (bytes.byteLength > INVOICE_PHOTO_MAX_BYTES)
          fail('too_large', 'A photo is too large. Take it again.');
        // Any hidden details left in the photo (location among them) are dropped before storing.
        bytes =
          jpegWithoutMetadata(bytes) ??
          fail('invalid_request', 'A photo could not be read. Take it again.');
      }
      files.push({ bytes, mediaType: file.mediaType, sha256: await documentByteDigest(bytes) });
    }
    const fingerprint = await documentByteDigest(
      new TextEncoder().encode(
        JSON.stringify([supplier, input.deliveredOn, kind, files.map((file) => file.sha256)]),
      ),
    );
    const replay = async () => {
      const row = await this.row(input.companyId, input.operationId);
      if (!row) return null;
      if (row.fingerprint !== fingerprint)
        fail('conflict', 'This upload was already used for another invoice. Start again.');
      return { invoice: (await this.get(input.companyId, row.id))!, replayed: true };
    };
    const earlier = await replay();
    if (earlier) return earlier;

    const objects = this.storage();
    const keys: string[] = [];
    for (const [index, file] of files.entries()) {
      const key = await invoiceObjectKey(
        input.companyId,
        input.operationId,
        index + 1,
        file.sha256,
        file.mediaType,
      );
      try {
        await objects.putIfAbsent(key, file.bytes, file.mediaType, file.sha256);
      } catch (error) {
        if (error instanceof InvoiceStorageError)
          fail('storage_unavailable', 'The invoice could not be saved. Try again.');
        throw error;
      }
      keys.push(key);
    }
    const addedAt = this.now().toISOString();
    try {
      await this.db.batch([
        this.db
          .prepare(
            `INSERT INTO supplier_invoices(company_id,id,supplier_name,delivered_on,keep_until,file_kind,page_count,
              fingerprint,status,added_by,added_level,device_id,added_at) VALUES(?,?,?,?,?,?,?,?,'unconfirmed',?,?,?,?)`,
          )
          .bind(
            input.companyId,
            input.operationId,
            supplier,
            input.deliveredOn,
            keepUntil(input.deliveredOn),
            kind,
            files.length,
            fingerprint,
            actor.userId,
            actor.level,
            actor.deviceId ?? null,
            addedAt,
          ),
        ...files.map((file, index) =>
          this.db
            .prepare(
              `INSERT INTO supplier_invoice_files(company_id,invoice_id,page,sha256,media_type,byte_size,object_key)
                VALUES(?,?,?,?,?,?,?)`,
            )
            .bind(
              input.companyId,
              input.operationId,
              index + 1,
              file.sha256,
              file.mediaType,
              file.bytes.byteLength,
              keys[index],
            ),
        ),
      ]);
    } catch (error) {
      // The same upload may have landed from another try in the meantime.
      const raced = await replay();
      if (raced) return raced;
      throw error;
    }
    return { invoice: (await this.get(input.companyId, input.operationId))!, replayed: false };
  }

  /** One page's file, for the café it belongs to. Removed invoices have no pages to open. */
  async file(companyId: string, invoiceId: string, page: number) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 8)
      fail('invalid_request', 'Invalid page.');
    const found = await this.db
      .prepare(
        `SELECT f.invoice_id,f.page,f.sha256,f.media_type,f.byte_size,f.object_key,i.delivered_on
          FROM supplier_invoice_files f JOIN supplier_invoices i ON i.company_id=f.company_id AND i.id=f.invoice_id
          WHERE f.company_id=? AND f.invoice_id=? AND f.page=? AND i.status!='removed'`,
      )
      .bind(companyId, invoiceId, page)
      .first<FileRow & { delivered_on: string }>();
    if (!found) return fail('missing', 'This page is not available.');
    let bytes: Uint8Array | null;
    try {
      bytes = await this.storage().read(found.object_key, found.byte_size);
    } catch (error) {
      if (error instanceof InvoiceStorageError)
        return fail('storage_unavailable', 'This page could not be opened. Try again.');
      throw error;
    }
    if (!bytes || (await documentByteDigest(bytes)) !== found.sha256)
      return fail('storage_unavailable', 'This page could not be opened. Try again.');
    return {
      bytes,
      mediaType: found.media_type,
      page: found.page,
      deliveredOn: found.delivered_on,
    };
  }

  /**
   * Removes an unconfirmed invoice added by mistake: the record stays (who removed it and when)
   * and its files are deleted. Removing again finishes deleting files a failed try left behind.
   */
  async remove(companyId: string, invoiceId: string, actor: InvoiceActor) {
    const row = await this.row(companyId, invoiceId);
    if (!row) return fail('missing', 'This invoice was not found.');
    if (row.status === 'confirmed') fail('conflict', 'A confirmed invoice stays.');
    if (row.status === 'unconfirmed') {
      const removedAt = this.now().toISOString();
      const result = await this.db
        .prepare(
          `UPDATE supplier_invoices SET status='removed',removed_by=?,removed_at=?
            WHERE company_id=? AND id=? AND status='unconfirmed'`,
        )
        .bind(actor.userId, removedAt, companyId, invoiceId)
        .run();
      if (!result.meta.changes) {
        const now = await this.row(companyId, invoiceId);
        if (now?.status !== 'removed') fail('conflict', 'This invoice changed. Reload and retry.');
      }
    }
    const current = (await this.row(companyId, invoiceId))!;
    let filesCleared = current.files_removed_at !== null;
    if (!filesCleared && this.objects) {
      const keys = (await this.files(companyId, [invoiceId])).map((file) => file.object_key);
      try {
        await this.objects.remove(keys);
        await this.db
          .prepare(
            `UPDATE supplier_invoices SET files_removed_at=?
              WHERE company_id=? AND id=? AND status='removed' AND files_removed_at IS NULL`,
          )
          .bind(this.now().toISOString(), companyId, invoiceId)
          .run();
        filesCleared = true;
      } catch (error) {
        // The invoice is already removed; its files are cleared on the next try (or by R4f).
        if (!(error instanceof InvoiceStorageError)) throw error;
      }
    }
    return { removed: true, filesCleared };
  }
}
