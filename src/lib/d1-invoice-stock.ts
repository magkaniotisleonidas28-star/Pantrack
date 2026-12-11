import { withDeliveryDate } from './d1-delivery-dates';
import { InventoryManagementError } from './d1-inventory-management';
import { recordPackageStock } from './d1-stock-pack';
import { InvoiceError } from './d1-supplier-invoices';
import { calculatedUseBy, validKeepsFor } from './delivery-dates';
import { documentByteDigest } from './document-byte-digest';
import type { UnitDimension } from './inventory-consumption-contract';
import { billedMinor, dayIn, type ComparedProduct, type StockSetup } from './invoice-comparison';
import { wallTime, zonedInstant } from './po-draft-schedule-contract';
import {
  INVOICE_STOCK_MAX_PACKAGES,
  shiftDays,
  type InvoiceLineInput,
  type InvoiceStockItem,
  type InvoiceStockOffer,
  type InvoiceSummary,
} from './supplier-invoice-contract';

// R4h (the owner's choice, 2026-12-10): after an invoice is confirmed, what arrived is offered for
// adding to stock, filled in from its lines in whole buying units, for a person to check first.
// Each product is a normal delivery (R3b's use-by date included), dated on the invoice's day:
// noon there in the café's time zone, or now when that's today. A product is skipped when a
// delivery of it was already recorded that day, or a count since then already includes it. Each
// product's delivery has a reference made from the café, invoice and product, so a retry, a
// second person or a second tab adds nothing twice.

type Setup = StockSetup & {
  configId: string;
  version: number;
  stockUnitId: string;
  latestCount: string | null;
};
type OfferState = {
  offer: InvoiceStockOffer;
  /** The time the deliveries are dated. */
  at: string;
  setups: Map<string, Setup>;
  references: Map<string, string>;
};

/** The delivery reference for one product from one invoice. */
async function reference(companyId: string, invoiceId: string, productId: string) {
  const digest = await documentByteDigest(
    new TextEncoder().encode(JSON.stringify(['invoice-stock', companyId, invoiceId, productId])),
  );
  return `invoice-stock-${digest}`;
}

const whole = (minor: bigint, pack: bigint) =>
  pack > BigInt(0) &&
  minor > BigInt(0) &&
  minor % pack === BigInt(0) &&
  minor / pack <= BigInt(INVOICE_STOCK_MAX_PACKAGES)
    ? Number(minor / pack)
    : null;

/**
 * What a confirmed invoice offers to add to stock, or null before the invoice's day (a delivery
 * can't be dated ahead). Products not counted in stock, unmatched, "not stock" or removed aren't
 * offered.
 */
export async function stockOffer(
  db: D1Database,
  companyId: string,
  invoice: InvoiceSummary,
  lines: readonly (InvoiceLineInput & { productRemoved?: boolean })[],
  products: ReadonlyMap<string, ComparedProduct>,
  zone: string,
  now: Date,
): Promise<OfferState | null> {
  const today = wallTime(now.getTime(), zone).slice(0, 10);
  if (invoice.deliveredOn > today) return null;
  const at = new Date(
    invoice.deliveredOn === today
      ? now.getTime()
      : zonedInstant(invoice.deliveredOn, '12:00', zone),
  ).toISOString();
  const grouped = new Map<string, InvoiceLineInput[]>();
  for (const line of lines) {
    if (line.notStock || line.productId === null || line.productRemoved) continue;
    if (!products.has(line.productId)) continue;
    grouped.set(line.productId, [...(grouped.get(line.productId) ?? []), line]);
  }
  const ids = [...grouped.keys()];
  const setups = new Map<string, Setup>(),
    references = new Map<string, string>();
  const state: OfferState = {
    offer: { deliveredOn: invoice.deliveredOn, items: [] },
    at,
    setups,
    references,
  };
  if (!ids.length) return state;
  const marks = ids.map(() => '?').join(',');
  const [setupRows, events, keeps] = await Promise.all([
    db
      .prepare(
        `SELECT b.product_id,b.dimension,b.version,b.config_id,b.latest_count_effective_at,
            c.purchase_quantity_minor,c.purchase_unit_label,c.stock_unit_id
          FROM inventory_balances_exact b JOIN inventory_config_versions c
            ON c.company_id=b.company_id AND c.product_id=b.product_id AND c.id=b.config_id
          WHERE b.company_id=? AND b.product_id IN (${marks})`,
      )
      .bind(companyId, ...ids)
      .all<{
        product_id: string;
        dimension: UnitDimension;
        version: number;
        config_id: string;
        latest_count_effective_at: string | null;
        purchase_quantity_minor: string | null;
        purchase_unit_label: string;
        stock_unit_id: string;
      }>(),
    // A day in any time zone lies within the UTC day before and after it.
    db
      .prepare(
        `SELECT id,product_id,dimension,quantity_minor,effective_at FROM inventory_events_exact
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
        id: string;
        product_id: string;
        dimension: string;
        quantity_minor: string | number | null;
        effective_at: string;
      }>(),
    db
      .prepare(
        `SELECT id,json_extract(data,'$.keepsForDays') AS days FROM products
          WHERE owner=? AND id IN (${marks})`,
      )
      .bind(companyId, ...ids)
      .all<{ id: string; days: unknown }>(),
  ]);
  for (const row of setupRows.results)
    setups.set(row.product_id, {
      dimension: row.dimension,
      purchaseMinor: row.purchase_quantity_minor,
      purchaseLabel: row.purchase_unit_label,
      configId: row.config_id,
      version: row.version,
      stockUnitId: row.stock_unit_id,
      latestCount: row.latest_count_effective_at,
    });
  const keepsFor = new Map(
    keeps.results
      .filter((row) => validKeepsFor(row.days))
      .map((row) => [row.id, row.days as number]),
  );
  const local = wallTime(Date.parse(at), zone);
  for (const productId of ids) {
    const setup = setups.get(productId);
    if (!setup) continue;
    const own = `movement:${await reference(companyId, invoice.id, productId)}`;
    references.set(productId, own.slice('movement:'.length));
    const pack = /^[1-9]\d{0,17}$/.test(setup.purchaseMinor ?? '')
      ? BigInt(setup.purchaseMinor!)
      : BigInt(0);
    const sameDay = events.results.filter(
      (event) =>
        event.product_id === productId && dayIn(event.effective_at, zone) === invoice.deliveredOn,
    );
    const added = events.results.find((event) => event.id === own);
    const days = keepsFor.get(productId);
    const item: InvoiceStockItem = {
      productId,
      productName: products.get(productId)!.name,
      status: 'unit',
      packages: null,
      unitLabel: setup.purchaseLabel,
      useBy: days === undefined ? null : calculatedUseBy(local, days),
    };
    if (added) {
      item.status = 'added';
      const minor = String(added.quantity_minor ?? '');
      item.packages = /^\d{1,19}$/.test(minor) ? whole(BigInt(minor), pack) : null;
    } else if (sameDay.length) item.status = 'recorded';
    else if (setup.latestCount && Date.parse(setup.latestCount) >= Date.parse(at))
      item.status = 'counted';
    else {
      const billed = billedMinor(products.get(productId)!, grouped.get(productId)!, setup);
      item.packages = billed === null ? null : whole(billed, pack);
      if (item.packages !== null) item.status = 'ready';
    }
    state.offer.items.push(item);
  }
  return state;
}

/**
 * Adds the ticked products to stock with the buying units the person checked. Every one must
 * still be ready (or already added from this invoice, which is skipped); otherwise nothing is
 * added and the person checks the list again.
 */
export async function addInvoiceStock(
  db: D1Database,
  state: OfferState,
  input: {
    companyId: string;
    supplier: string;
    items: readonly { productId: string; packages: number }[];
    actor: string;
  },
) {
  const byProduct = new Map(state.offer.items.map((item) => [item.productId, item]));
  const ticked = new Set<string>();
  for (const { productId } of input.items) {
    const item = byProduct.get(productId);
    if (ticked.has(productId) || !item || (item.status !== 'ready' && item.status !== 'added'))
      throw new InvoiceError('conflict', 'Stock changed since this list loaded. Check it again.');
    ticked.add(productId);
  }
  for (const { productId, packages } of input.items) {
    if (byProduct.get(productId)!.status === 'added') continue;
    const setup = state.setups.get(productId)!,
      operationId = state.references.get(productId)!,
      useBy = byProduct.get(productId)!.useBy;
    try {
      await withDeliveryDate(
        db,
        {
          companyId: input.companyId,
          productId,
          operationId,
          expectedVersion: setup.version,
          effectiveAt: state.at,
          actor: input.actor,
          useBy: useBy ? { date: useBy, printed: false } : undefined,
        },
        (extra) =>
          recordPackageStock(
            db,
            {
              companyId: input.companyId,
              productId,
              operationId,
              actor: input.actor,
              configId: setup.configId,
              expectedVersion: setup.version,
              action: 'receive',
              quantity: {
                packages: String(packages),
                remainder: '0',
                remainderUnitId: setup.stockUnitId,
              },
              effectiveAt: state.at,
              note: `From the ${input.supplier} invoice`.slice(0, 300),
              fromIncoming: false,
            },
            extra,
          ),
      );
    } catch (error) {
      // Products before it are added and show as added; this one and the rest wait for a recheck.
      if (error instanceof InventoryManagementError)
        throw new InvoiceError('conflict', 'Stock changed while adding. Check the list again.');
      throw error;
    }
  }
}
