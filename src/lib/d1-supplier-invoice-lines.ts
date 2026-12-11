import { D1InvoiceReading, type ReadingClaim } from './d1-invoice-reading';
import { addInvoiceStock, stockOffer } from './d1-invoice-stock';
import { InvoiceError, type D1SupplierInvoices } from './d1-supplier-invoices';
import type { UnitDimension } from './inventory-consumption-contract';
import {
  compareInvoice,
  dayIn,
  knownZone,
  type ComparedProduct,
  type StockSetup,
} from './invoice-comparison';
import {
  checkedReading,
  ReaderNotSent,
  type InvoiceReader,
  type ReaderOutput,
  type ReaderProduct,
} from './invoice-reader';
import type { Product } from './pantry';
import {
  invoiceChecks,
  shiftDays,
  type InvoiceComparison,
  type InvoiceConfirmation,
  type InvoiceConfirmRequest,
  type InvoiceDetail,
  type InvoiceLevel,
  type InvoiceLine,
  type InvoiceLines,
  type InvoiceLinesRequest,
  type InvoicePriceChange,
  type InvoiceReading,
  type InvoiceStockRequest,
  type InvoiceSummary,
  type SavedInvoiceLines,
} from './supplier-invoice-contract';

// R4c (decision 0017): an invoice's lines, readings and confirmation. Every level sees the lines
// (invoices are the one place Staff see prices); managers and the owner save lines, ask the
// reader and confirm (the route checks levels). Each save is a new version, all kept; a reading
// only proposes lines and is never saved as them; confirming names the version it confirms, so
// nobody confirms lines they haven't seen. Retries with the same operation id change nothing.
//
// R4d: managers and the owner also see each product compared with the café's price and that
// day's recorded deliveries. Confirming saves the ticked price changes in the same batch, each
// recorded with the price it replaced; the database refuses one whose price moved since.
//
// R4e: a reading runs only while the month's $10 has room; it claims a reserve first and settles
// with what it cost, together with the reading it records.
//
// R4h: once confirmed, managers and the owner see what to add to stock from it, where stock is
// counted (d1-invoice-stock.ts), and add the products they tick.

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
  billed_more: number | null;
  confirmed_at: string;
  confirmed_level: 'manager' | 'owner';
};
type Catalog = {
  active: Map<string, ReaderProduct>;
  names: Map<string, string>;
  /** Active products as the comparison needs them (R4d). */
  compared: Map<string, ComparedProduct>;
};
type PriceChangeRow = {
  product_id: string;
  price_before: number | null;
  price_after: number;
};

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
  private readonly reading: D1InvoiceReading;
  constructor(
    private readonly db: D1Database,
    private readonly invoices: D1SupplierInvoices,
    private readonly options: { clock?: { now(): Date } } = {},
  ) {
    this.reading = new D1InvoiceReading(db, options);
  }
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
      names = new Map<string, string>(),
      compared = new Map<string, ComparedProduct>();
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
      const unit = typeof product.unit === 'string' ? product.unit : '',
        price =
          product.priceKnown !== false && typeof product.price === 'number' && product.price > 0
            ? Math.round(product.price)
            : null;
      active.set(row.id, {
        id: row.id,
        name,
        unit,
        supplier: typeof product.supplier === 'string' ? product.supplier : '',
        price,
      });
      compared.set(row.id, {
        id: row.id,
        name,
        unit,
        pack: typeof product.pack === 'string' ? product.pack : '',
        price,
        ...(product.contents ? { contents: product.contents } : {}),
      });
    }
    return { active, names, compared };
  }

  /**
   * The saved lines against the café's prices and the deliveries recorded on the invoice's day,
   * in the café's time zone. Only products counted in stock are checked against deliveries.
   */
  private async compare(
    companyId: string,
    invoice: InvoiceSummary,
    lines: SavedInvoiceLines,
    catalog: Catalog,
    zone: string,
  ): Promise<InvoiceComparison> {
    const ids = [
      ...new Set(
        lines.lines.flatMap((line) =>
          line.productId && !line.notStock && catalog.compared.has(line.productId)
            ? [line.productId]
            : [],
        ),
      ),
    ];
    const stock = new Map<string, StockSetup>(),
      arrived = new Map<string, bigint>();
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      const [setups, events] = await Promise.all([
        this.db
          .prepare(
            `SELECT b.product_id,b.dimension,c.purchase_quantity_minor,c.purchase_unit_label
              FROM inventory_balances_exact b JOIN inventory_config_versions c
                ON c.company_id=b.company_id AND c.product_id=b.product_id AND c.id=b.config_id
              WHERE b.company_id=? AND b.product_id IN (${marks})`,
          )
          .bind(companyId, ...ids)
          .all<{
            product_id: string;
            dimension: UnitDimension;
            purchase_quantity_minor: string | null;
            purchase_unit_label: string;
          }>(),
        // A day in any time zone lies within the UTC day before and after it.
        this.db
          .prepare(
            `SELECT product_id,dimension,quantity_minor,effective_at FROM inventory_events_exact
              WHERE company_id=? AND action IN ('receive','order_receipt') AND effective_at>=? AND effective_at<?
                AND product_id IN (${marks})`,
          )
          .bind(
            companyId,
            shiftDays(invoice.deliveredOn, -1) + 'T00:00:00.000Z',
            shiftDays(invoice.deliveredOn, 2) + 'T00:00:00.000Z',
            ...ids,
          )
          .all<{
            product_id: string;
            dimension: string;
            quantity_minor: string | number | null;
            effective_at: string;
          }>(),
      ]);
      for (const row of setups.results)
        stock.set(row.product_id, {
          dimension: row.dimension,
          purchaseMinor: row.purchase_quantity_minor,
          purchaseLabel: row.purchase_unit_label,
        });
      for (const event of events.results) {
        const setup = stock.get(event.product_id),
          minor = String(event.quantity_minor ?? '');
        if (!setup || event.dimension !== setup.dimension || !/^\d{1,19}$/.test(minor)) continue;
        if (dayIn(event.effective_at, zone) !== invoice.deliveredOn) continue;
        arrived.set(event.product_id, (arrived.get(event.product_id) ?? BigInt(0)) + BigInt(minor));
      }
    }
    return compareInvoice({ lines: lines.lines, products: catalog.compared, stock, arrived });
  }

  private async priceChanges(
    companyId: string,
    invoiceId: string,
    catalog: Catalog,
  ): Promise<InvoicePriceChange[]> {
    const rows = (
      await this.db
        .prepare(
          `SELECT product_id,price_before,price_after FROM supplier_invoice_price_changes
            WHERE company_id=? AND invoice_id=? ORDER BY rowid`,
        )
        .bind(companyId, invoiceId)
        .all<PriceChangeRow>()
    ).results;
    return rows.map((row) => ({
      productId: row.product_id,
      productName: catalog.names.get(row.product_id) ?? row.product_id,
      unit: catalog.compared.get(row.product_id)?.unit ?? '',
      from: row.price_before,
      to: row.price_after,
    }));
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

  /** The latest successful reading of an invoice, with removed products marked. */
  private async latestReading(
    companyId: string,
    invoiceId: string,
    catalog: Catalog,
  ): Promise<InvoiceReading | null> {
    const row = await this.db
      .prepare(
        `SELECT id,reader,result_json FROM supplier_invoice_readings
          WHERE company_id=? AND invoice_id=? AND outcome='read' ORDER BY requested_at DESC,rowid DESC LIMIT 1`,
      )
      .bind(companyId, invoiceId)
      .first<{ id: string; reader: string; result_json: string | null }>();
    if (!row?.result_json) return null;
    const data = JSON.parse(row.result_json) as InvoiceLines;
    return {
      readingId: row.id,
      reader: row.reader,
      invoiceTotal: data.invoiceTotal,
      lines: data.lines.map((line) => ({
        ...line,
        productRemoved: line.productId ? !catalog.active.has(line.productId) : false,
      })),
    };
  }

  private async confirmation(companyId: string, invoiceId: string) {
    return this.db
      .prepare(
        `SELECT line_version,operation_id,adds_up,billed_more,confirmed_at,confirmed_level
          FROM supplier_invoice_confirmations WHERE company_id=? AND invoice_id=?`,
      )
      .bind(companyId, invoiceId)
      .first<ConfirmationRow>();
  }

  /**
   * One invoice with its latest lines. Managers and the owner also get products to match and,
   * before confirming, the comparison; after, the prices confirming changed.
   */
  async detail(
    companyId: string,
    invoiceId: string,
    level: InvoiceLevel,
    reader: InvoiceReader | null = null,
    timeZone: string | null = null,
    { stock = false }: { stock?: boolean } = {},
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
          billedMore: confirmed.billed_more,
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
      // Reading needs a reader on this server and room in the month (R4e).
      const open = invoice.status === 'unconfirmed';
      const usage = reader && open ? await this.reading.usage(companyId, true) : null;
      answer.canRead = !!usage && !usage.limitReached;
      if (usage?.limitReached) answer.readingLimitReached = true;
      if (open && !answer.lines)
        answer.latestReading = await this.latestReading(companyId, invoiceId, catalog);
      if (answer.lines && invoice.status === 'unconfirmed')
        answer.comparison = await this.compare(
          companyId,
          invoice,
          answer.lines,
          catalog,
          knownZone(timeZone),
        );
      if (confirmation)
        confirmation.priceChanges = await this.priceChanges(companyId, invoiceId, catalog);
      // R4h: only where stock is counted, and only with something to show.
      if (stock && confirmation && answer.lines) {
        const offer = await stockOffer(
          this.db,
          companyId,
          invoice,
          answer.lines.lines,
          catalog.compared,
          knownZone(timeZone),
          new Date(this.now()),
        );
        if (offer?.offer.items.length) answer.stock = offer.offer;
      }
    }
    return answer;
  }

  /** R4h: adds the ticked products of a confirmed invoice to stock, dated on its day. */
  async stock(input: InvoiceStockRequest, actor: LinesActor & { email: string }) {
    const { companyId, invoiceId } = input;
    const invoice = await this.invoice(companyId, invoiceId);
    if (invoice.status !== 'confirmed') fail('conflict', 'Confirm the invoice first.');
    const [row, catalog] = await Promise.all([
      this.latest(companyId, invoiceId),
      this.catalog(companyId),
    ]);
    if (!row) return fail('conflict', 'This invoice has no lines.');
    const zone = knownZone(input.timeZone);
    const state = await stockOffer(
      this.db,
      companyId,
      invoice,
      this.saved(row, catalog).lines,
      catalog.compared,
      zone,
      new Date(this.now()),
    );
    if (!state) return fail('conflict', 'Add it to stock on the day it arrives.');
    await addInvoiceStock(this.db, state, {
      companyId,
      supplier: invoice.supplier,
      items: input.items,
      actor: actor.email,
    });
    return this.detail(companyId, invoiceId, actor.level, null, zone, { stock: true });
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
      return {
        ...(await this.detail(companyId, invoiceId, actor.level, null, input.timeZone)),
        replayed: true,
      };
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
    return {
      ...(await this.detail(companyId, invoiceId, actor.level, null, input.timeZone)),
      replayed: false,
    };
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
    // The month's reserve is held before anything is read (R4e).
    let claim: ReadingClaim;
    try {
      claim = await this.reading.claim({
        companyId,
        readingId: operationId,
        invoiceId,
        reader: reader.name,
        actor: actor.userId,
      });
    } catch (error) {
      const raced = await replay();
      if (raced) return raced;
      if ((await this.invoices.get(companyId, invoiceId))?.status !== 'unconfirmed')
        fail('conflict', 'This invoice is confirmed.');
      throw error;
    }
    if (claim === 'cap_reached')
      fail('cap_reached', 'Reading is paused until next month. Type the lines in.');
    if (claim === 'exists') {
      const raced = await replay();
      if (raced) return raced;
      fail('reader_failed', 'That reading didn’t finish. Read again, or type the lines in.');
    }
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
        );
    let result: InvoiceLines, output: ReaderOutput;
    try {
      output = await reader.read({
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
      result = checkedReading(output.proposal, [...catalog.active.values()]);
    } catch (error) {
      // The reserve stays counted, since a failed reading may still have been billed, unless the
      // reader refused before sending anything.
      const notSent = error instanceof ReaderNotSent;
      await this.db
        .batch([
          this.reading.settle(companyId, operationId, 'failed', null, notSent),
          record('failed', null),
        ])
        .catch(() => {});
      return fail(
        'reader_failed',
        notSent
          ? 'This invoice can’t be read automatically. Type the lines in.'
          : 'The lines couldn’t be read. Type them in.',
      );
    }
    try {
      await this.db.batch([
        this.reading.settle(companyId, operationId, 'read', output),
        record('read', result),
      ]);
    } catch (error) {
      // Another try with this id may have recorded it first.
      const raced = await replay();
      if (raced) return raced;
      throw error;
    }
    return { readingId: operationId, reader: reader.name, ...result, replayed: false };
  }

  /**
   * Confirms the latest lines and updates the ticked prices, in one batch. Different items must be
   * sorted first; "doesn't add up" and "billed more than arrived" need `anyway`. Each ticked price
   * must still be one the comparison offers, from the price shown.
   */
  async confirm(input: InvoiceConfirmRequest, actor: LinesActor) {
    const { companyId, invoiceId } = input;
    const zone = knownZone(input.timeZone);
    const invoice = await this.invoice(companyId, invoiceId);
    const ticked = (changes: { productId: string; to: number }[]) =>
      JSON.stringify(changes.map((c) => `${c.productId}:${c.to}`).sort());
    const replay = async () => {
      const done = await this.confirmation(companyId, invoiceId);
      if (!done) return null;
      if (done.operation_id !== input.operationId)
        fail('conflict', 'This invoice is already confirmed.');
      const made = (
        await this.db
          .prepare(
            `SELECT product_id,price_after FROM supplier_invoice_price_changes WHERE company_id=? AND invoice_id=?`,
          )
          .bind(companyId, invoiceId)
          .all<{ product_id: string; price_after: number }>()
      ).results.map((row) => ({ productId: row.product_id, to: row.price_after }));
      if (ticked(made) !== ticked(input.prices))
        fail('conflict', 'This invoice was already confirmed with other prices.');
      return {
        ...(await this.detail(companyId, invoiceId, actor.level, null, zone)),
        replayed: true,
      };
    };
    const earlier = await replay();
    if (earlier) return earlier;
    const row = await this.latest(companyId, invoiceId);
    if (!row) return fail('invalid_request', 'Save the lines first.');
    if (row.version !== input.lineVersion) fail('conflict', 'The lines changed. Check them again.');
    if (new Set(input.prices.map((price) => price.productId)).size !== input.prices.length)
      fail('invalid_request', 'Each product’s price is changed once.');
    const catalog = await this.catalog(companyId);
    const lines = this.saved(row, catalog);
    const checks = invoiceChecks(lines);
    if (checks.differentItems > 0)
      fail('different_items', 'Match each different item, or mark it Not stock.');
    const comparison = await this.compare(companyId, invoice, lines, catalog, zone);
    if (!checks.addsUp && !input.anyway)
      fail('doesnt_add_up', 'It doesn’t add up. Confirm anyway?');
    if (comparison.billedMore > 0 && !input.anyway)
      fail('billed_more', 'Billed for more than arrived. Confirm anyway?');
    const offered = (prices: InvoicePriceChange[]) =>
      input.prices.every((price) =>
        prices.some(
          (change) =>
            change.productId === price.productId &&
            change.from === price.from &&
            change.to === price.to,
        ),
      );
    const changed = () => fail('prices_changed', 'Prices changed since you checked. Check again.');
    if (!offered(comparison.priceChanges)) changed();
    const at = this.now();
    try {
      await this.db.batch([
        this.db
          .prepare(
            `INSERT INTO supplier_invoice_confirmations(company_id,invoice_id,line_version,operation_id,adds_up,
              billed_more,confirmed_by,confirmed_level,confirmed_at) VALUES(?,?,?,?,?,?,?,?,?)`,
          )
          .bind(
            companyId,
            invoiceId,
            row.version,
            input.operationId,
            checks.addsUp ? 1 : 0,
            comparison.billedMore,
            actor.userId,
            actor.level,
            at,
          ),
        // Each change is recorded first: the database refuses it unless the product still has the
        // price shown, so the update after it never overwrites a newer price.
        ...input.prices.flatMap((price) => [
          this.db
            .prepare(
              `INSERT INTO supplier_invoice_price_changes(company_id,invoice_id,product_id,operation_id,
                price_before,price_after,changed_by,changed_level,changed_at) VALUES(?,?,?,?,?,?,?,?,?)`,
            )
            .bind(
              companyId,
              invoiceId,
              price.productId,
              input.operationId,
              price.from,
              price.to,
              actor.userId,
              actor.level,
              at,
            ),
          this.db
            .prepare(
              `UPDATE products SET data=json_set(data,'$.price',?,'$.priceKnown',json('true'))
                WHERE owner=? AND id=? AND json_extract(data,'$.removedAt') IS NULL`,
            )
            .bind(price.to, companyId, price.productId),
        ]),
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
      const fresh = await this.catalog(companyId);
      if (!offered((await this.compare(companyId, invoice, lines, fresh, zone)).priceChanges))
        changed();
      throw error;
    }
    return {
      ...(await this.detail(companyId, invoiceId, actor.level, null, zone)),
      replayed: false,
    };
  }
}
