import { InvoiceError, type D1SupplierInvoices } from './d1-supplier-invoices';
import { checkedReading, type InvoiceReader, type ReaderProduct } from './invoice-reader';
import type { Product } from './pantry';
import {
  invoiceChecks,
  type InvoiceConfirmation,
  type InvoiceConfirmRequest,
  type InvoiceDetail,
  type InvoiceLevel,
  type InvoiceLine,
  type InvoiceLines,
  type InvoiceLinesRequest,
  type InvoiceReading,
  type SavedInvoiceLines,
} from './supplier-invoice-contract';

// R4c (decision 0017): an invoice's lines, readings and confirmation. Every level sees the lines
// (invoices are the one place Staff see prices); managers and the owner save lines, ask the
// reader and confirm (the route checks levels). Each save is a new version, all kept; a reading
// only proposes lines and is never saved as them; confirming names the version it confirms, so
// nobody confirms lines they haven't seen. Retries with the same operation id change nothing.

type Fail = (code: InvoiceError['code'], message: string) => never;
const fail: Fail = (code, message) => {
  throw new InvoiceError(code, message);
};

export type LinesActor = { userId: string; level: InvoiceLevel };
type VersionRow = {
  invoice_id: string;
  version: number;
  operation_id: string;
  data_json: string;
  source: 'typed' | 'reader';
  reading_id: string | null;
  saved_at: string;
  saved_level: 'manager' | 'owner';
};
type ConfirmationRow = {
  line_version: number;
  operation_id: string;
  adds_up: number;
  confirmed_at: string;
  confirmed_level: 'manager' | 'owner';
};
type Catalog = { active: Map<string, ReaderProduct>; names: Map<string, string> };

const tidy = (value: string) => value.replace(/\s+/g, ' ').trim();
/** What a save holds, without the product names (a renamed product is still the same save). */
const saveKey = (data: InvoiceLines, readingId: string | null) =>
  JSON.stringify([
    readingId,
    data.invoiceTotal,
    data.lines.map((line) => [
      line.description,
      line.quantity,
      line.unit,
      line.unitPrice,
      line.lineTotal,
      line.productId,
      line.notStock,
    ]),
  ]);

export class D1SupplierInvoiceLines {
  constructor(
    private readonly db: D1Database,
    private readonly invoices: D1SupplierInvoices,
    private readonly options: { clock?: { now(): Date } } = {},
  ) {}
  private now() {
    return (this.options.clock?.now() ?? new Date()).toISOString();
  }

  /** The café's products: the ones lines can be matched to, and every name (removed ones too). */
  private async catalog(companyId: string): Promise<Catalog> {
    const rows = (
      await this.db
        .prepare('SELECT id,data FROM products WHERE owner=?')
        .bind(companyId)
        .all<{ id: string; data: string }>()
    ).results;
    const active = new Map<string, ReaderProduct>(),
      names = new Map<string, string>();
    for (const row of rows) {
      let product: Partial<Product>;
      try {
        product = JSON.parse(row.data) as Partial<Product>;
      } catch {
        continue;
      }
      const name = typeof product.name === 'string' ? product.name : row.id;
      names.set(row.id, name);
      if (product.removedAt) continue;
      active.set(row.id, {
        id: row.id,
        name,
        unit: typeof product.unit === 'string' ? product.unit : '',
        supplier: typeof product.supplier === 'string' ? product.supplier : '',
        price:
          product.priceKnown !== false && typeof product.price === 'number' && product.price > 0
            ? Math.round(product.price)
            : null,
      });
    }
    return { active, names };
  }

  private async invoice(companyId: string, invoiceId: string) {
    const invoice = await this.invoices.get(companyId, invoiceId);
    if (!invoice || invoice.status === 'removed')
      return fail('missing', 'This invoice was not found.');
    return invoice;
  }

  private async latest(companyId: string, invoiceId: string) {
    return this.db
      .prepare(
        `SELECT invoice_id,version,operation_id,data_json,source,reading_id,saved_at,saved_level
          FROM supplier_invoice_line_versions WHERE company_id=? AND invoice_id=? ORDER BY version DESC LIMIT 1`,
      )
      .bind(companyId, invoiceId)
      .first<VersionRow>();
  }

  private saved(row: VersionRow, catalog: Catalog): SavedInvoiceLines {
    const data = JSON.parse(row.data_json) as InvoiceLines;
    return {
      version: row.version,
      source: row.source,
      savedAt: row.saved_at,
      savedLevel: row.saved_level,
      invoiceTotal: data.invoiceTotal,
      lines: data.lines.map((line) => ({
        ...line,
        // The product's current name; a removed product's line needs matching again.
        productName: line.productId
          ? (catalog.names.get(line.productId) ?? line.productName)
          : null,
        productRemoved: line.productId ? !catalog.active.has(line.productId) : false,
      })),
    };
  }

  private async confirmation(companyId: string, invoiceId: string) {
    return this.db
      .prepare(
        `SELECT line_version,operation_id,adds_up,confirmed_at,confirmed_level
          FROM supplier_invoice_confirmations WHERE company_id=? AND invoice_id=?`,
      )
      .bind(companyId, invoiceId)
      .first<ConfirmationRow>();
  }

  /** One invoice with its latest lines; managers and the owner also get products to match. */
  async detail(
    companyId: string,
    invoiceId: string,
    level: InvoiceLevel,
    reader: InvoiceReader | null = null,
  ): Promise<InvoiceDetail> {
    const invoice = await this.invoice(companyId, invoiceId);
    const [row, confirmed, catalog] = await Promise.all([
      this.latest(companyId, invoiceId),
      this.confirmation(companyId, invoiceId),
      this.catalog(companyId),
    ]);
    const confirmation: InvoiceConfirmation | null = confirmed
      ? {
          lineVersion: confirmed.line_version,
          addsUp: confirmed.adds_up === 1,
          confirmedAt: confirmed.confirmed_at,
          confirmedLevel: confirmed.confirmed_level,
        }
      : null;
    const answer: InvoiceDetail = {
      invoice,
      lines: row ? this.saved(row, catalog) : null,
      confirmation,
    };
    if (level !== 'staff') {
      answer.products = [...catalog.active.values()]
        .map(({ id, name, unit, supplier }) => ({ id, name, unit, supplier }))
        .sort((a, b) => a.name.localeCompare(b.name));
      answer.canRead = !!reader && invoice.status === 'unconfirmed';
    }
    return answer;
  }

  /** Saves the lines as the next version, on top of the version the person started from. */
  async save(input: InvoiceLinesRequest, actor: LinesActor) {
    const { companyId, invoiceId } = input;
    const invoice = await this.invoice(companyId, invoiceId);
    const catalog = await this.catalog(companyId);
    const lines: InvoiceLine[] = input.lines.map((line) => ({
      description: tidy(line.description),
      quantity: line.quantity,
      unit: line.unit === null ? null : tidy(line.unit) || null,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      productId: line.productId,
      notStock: line.notStock,
      productName:
        line.productId === null ? null : (catalog.active.get(line.productId)?.name ?? null),
    }));
    const data: InvoiceLines = { invoiceTotal: input.invoiceTotal, lines };

    // A retried save returns the save it made, even if the catalog changed since.
    const replay = async () => {
      const row = await this.db
        .prepare(
          `SELECT invoice_id,version,operation_id,data_json,source,reading_id,saved_at,saved_level
            FROM supplier_invoice_line_versions WHERE company_id=? AND operation_id=?`,
        )
        .bind(companyId, input.operationId)
        .first<VersionRow>();
      if (!row) return null;
      if (
        row.invoice_id !== invoiceId ||
        saveKey(JSON.parse(row.data_json) as InvoiceLines, row.reading_id) !==
          saveKey(data, input.readingId)
      )
        fail('conflict', 'This save was already used for other lines. Start again.');
      return { ...(await this.detail(companyId, invoiceId, actor.level)), replayed: true };
    };
    const earlier = await replay();
    if (earlier) return earlier;
    for (const line of input.lines) {
      if (line.productId !== null && line.notStock)
        fail('invalid_request', 'A line is a product or not stock, not both.');
      const product = line.productId === null ? null : catalog.active.get(line.productId);
      if (line.productId !== null && !product)
        fail('invalid_request', 'A matched product was removed. Choose it again.');
      if (product && line.quantity === null)
        fail('invalid_request', 'Add the quantity for each product line.');
      if (product && line.lineTotal < 0)
        fail('invalid_request', 'A product line can’t be below zero. Use Not stock for credits.');
    }
    if (invoice.status === 'confirmed') fail('conflict', 'This invoice is confirmed.');
    const current = await this.latest(companyId, invoiceId);
    if ((current?.version ?? 0) !== input.baseVersion)
      fail('conflict', 'Someone else changed these lines. Reload them.');
    if (input.readingId !== null) {
      const reading = await this.db
        .prepare(
          `SELECT 1 AS found FROM supplier_invoice_readings
            WHERE company_id=? AND id=? AND invoice_id=? AND outcome='read'`,
        )
        .bind(companyId, input.readingId, invoiceId)
        .first();
      if (!reading) fail('invalid_request', 'This reading is not for this invoice.');
    }
    try {
      await this.db
        .prepare(
          `INSERT INTO supplier_invoice_line_versions(company_id,invoice_id,version,operation_id,data_json,source,
            reading_id,saved_by,saved_level,saved_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          companyId,
          invoiceId,
          input.baseVersion + 1,
          input.operationId,
          JSON.stringify(data),
          input.readingId === null ? 'typed' : 'reader',
          input.readingId,
          actor.userId,
          actor.level,
          this.now(),
        )
        .run();
    } catch (error) {
      // The same save may have landed from another try, or someone else saved first.
      const raced = await replay();
      if (raced) return raced;
      const now = await this.invoices.get(companyId, invoiceId);
      if (now?.status !== 'unconfirmed') fail('conflict', 'This invoice is confirmed.');
      if (((await this.latest(companyId, invoiceId))?.version ?? 0) !== input.baseVersion)
        fail('conflict', 'Someone else changed these lines. Reload them.');
      throw error;
    }
    return { ...(await this.detail(companyId, invoiceId, actor.level)), replayed: false };
  }

  /** Asks the reader to propose lines. The proposal is recorded but never saved as the lines. */
  async read(
    input: { companyId: string; invoiceId: string; operationId: string },
    actor: LinesActor,
    reader: InvoiceReader | null,
  ): Promise<InvoiceReading & { replayed: boolean }> {
    const { companyId, invoiceId, operationId } = input;
    const replay = async () => {
      const earlier = await this.db
        .prepare(
          `SELECT invoice_id,reader,outcome,result_json FROM supplier_invoice_readings WHERE company_id=? AND id=?`,
        )
        .bind(companyId, operationId)
        .first<{
          invoice_id: string;
          reader: string;
          outcome: string;
          result_json: string | null;
        }>();
      if (!earlier) return null;
      if (earlier.invoice_id !== invoiceId)
        fail('conflict', 'This reading was already used for another invoice. Start again.');
      if (earlier.outcome !== 'read' || !earlier.result_json)
        fail('reader_failed', 'The lines couldn’t be read. Type them in.');
      return {
        readingId: operationId,
        reader: earlier.reader,
        ...(JSON.parse(earlier.result_json!) as InvoiceLines),
        replayed: true,
      };
    };
    const earlier = await replay();
    if (earlier) return earlier;
    const invoice = await this.invoice(companyId, invoiceId);
    if (invoice.status === 'confirmed') fail('conflict', 'This invoice is confirmed.');
    if (!reader) return fail('reader_unavailable', 'Reading isn’t available. Type the lines in.');
    const catalog = await this.catalog(companyId);
    const record = (outcome: 'read' | 'failed', result: InvoiceLines | null) =>
      this.db
        .prepare(
          `INSERT INTO supplier_invoice_readings(company_id,id,invoice_id,reader,requested_by,requested_at,outcome,result_json)
            VALUES(?,?,?,?,?,?,?,?)`,
        )
        .bind(
          companyId,
          operationId,
          invoiceId,
          reader.name,
          actor.userId,
          this.now(),
          outcome,
          result ? JSON.stringify(result) : null,
        )
        .run();
    let result: InvoiceLines;
    try {
      const raw = await reader.read({
        supplier: invoice.supplier,
        deliveredOn: invoice.deliveredOn,
        kind: invoice.kind,
        pageCount: invoice.pages.length,
        products: [...catalog.active.values()],
        pages: async () => {
          const pages = [];
          for (const page of invoice.pages)
            pages.push(await this.invoices.file(companyId, invoiceId, page.page));
          return pages;
        },
      });
      result = checkedReading(raw, [...catalog.active.values()]);
    } catch {
      await record('failed', null).catch(() => {});
      return fail('reader_failed', 'The lines couldn’t be read. Type them in.');
    }
    try {
      await record('read', result);
    } catch (error) {
      // Another try with this id may have recorded it first.
      const raced = await replay();
      if (raced) return raced;
      throw error;
    }
    return { readingId: operationId, reader: reader.name, ...result, replayed: false };
  }

  /** Confirms the latest lines. Different items must be sorted first; "doesn't add up" needs `anyway`. */
  async confirm(input: InvoiceConfirmRequest, actor: LinesActor) {
    const { companyId, invoiceId } = input;
    await this.invoice(companyId, invoiceId);
    const replay = async () => {
      const done = await this.confirmation(companyId, invoiceId);
      if (!done) return null;
      if (done.operation_id !== input.operationId)
        fail('conflict', 'This invoice is already confirmed.');
      return { ...(await this.detail(companyId, invoiceId, actor.level)), replayed: true };
    };
    const earlier = await replay();
    if (earlier) return earlier;
    const row = await this.latest(companyId, invoiceId);
    if (!row) return fail('invalid_request', 'Save the lines first.');
    if (row.version !== input.lineVersion) fail('conflict', 'The lines changed. Check them again.');
    const lines = this.saved(row, await this.catalog(companyId));
    const checks = invoiceChecks(lines);
    if (checks.differentItems > 0)
      fail('different_items', 'Match each different item, or mark it Not stock.');
    if (!checks.addsUp && !input.anyway)
      fail('doesnt_add_up', 'It doesn’t add up. Confirm anyway?');
    try {
      await this.db.batch([
        this.db
          .prepare(
            `INSERT INTO supplier_invoice_confirmations(company_id,invoice_id,line_version,operation_id,adds_up,
              confirmed_by,confirmed_level,confirmed_at) VALUES(?,?,?,?,?,?,?,?)`,
          )
          .bind(
            companyId,
            invoiceId,
            row.version,
            input.operationId,
            checks.addsUp ? 1 : 0,
            actor.userId,
            actor.level,
            this.now(),
          ),
        this.db
          .prepare(
            `UPDATE supplier_invoices SET status='confirmed' WHERE company_id=? AND id=? AND status='unconfirmed'`,
          )
          .bind(companyId, invoiceId),
      ]);
    } catch (error) {
      const raced = await replay();
      if (raced) return raced;
      if (((await this.latest(companyId, invoiceId))?.version ?? 0) !== input.lineVersion)
        fail('conflict', 'The lines changed. Check them again.');
      const now = await this.invoices.get(companyId, invoiceId);
      if (!now || now.status === 'removed') fail('missing', 'This invoice was not found.');
      throw error;
    }
    return { ...(await this.detail(companyId, invoiceId, actor.level)), replayed: false };
  }
}
