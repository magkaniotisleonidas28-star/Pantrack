// Expiry reminders (R3c, decision 0016): "Use soon" and "Expired" for what is left of each dated
// delivery, worked out each time from stock records. Reads only; nothing is stored or cleared.
import {
  expiryKind,
  sortReminders,
  USE_SOON_DAYS,
  whatIsLeft,
  type ExpiryReminder,
  type StockAddition,
} from './expiry-reminders';
import { addDays } from './delivery-dates';
import type { UnitDimension } from './inventory-consumption-contract';
import { curatedUnit, customUnit, type UnitDefinition } from './inventory-quantities';
import { PRODUCT_P_ACTIVE_SQL } from './product-removal';
import {
  DEFAULT_MEASUREMENT_SYSTEM,
  formatEveryday,
  friendlyContainers,
  shortUnitLabel,
  type MeasurementSystem,
} from './unit-preferences';

type ProductRow = {
  product_id: string;
  dimension: UnitDimension;
  on_hand_minor: string;
  version: number;
  purchase_unit_label: string;
  purchase_quantity_minor: string | null;
  stock_unit_id: string;
  stock_unit_version: number;
  kind: string;
  label: string;
  numerator: string;
  denominator: string;
};

type AdditionRow = {
  id: string;
  product_id: string;
  dimension: UnitDimension;
  effective_at: string;
  recorded_at: string;
  quantity_minor: string | null;
  use_by: string | null;
  cleared: number;
};

/**
 * An amount in the product's stock unit to 2 decimal places (rounded half up), as the waste form
 * fills it in. Exact enough: recording it clears the delivery whatever is entered.
 */
export function amountInUnit(
  minor: string,
  dimension: UnitDimension,
  unit: UnitDefinition,
): string {
  const scale = dimension === 'count' ? BigInt(1) : BigInt(1000000);
  const top = BigInt(minor) * BigInt(unit.denominator) * BigInt(100),
    bottom = scale * BigInt(unit.numerator);
  const hundredths = (top * BigInt(2) + bottom) / (bottom * BigInt(2));
  const fraction = (hundredths % BigInt(100)).toString().padStart(2, '0').replace(/0+$/, '');
  return (hundredths / BigInt(100)).toString() + (fraction ? '.' + fraction : '');
}

/**
 * The café's reminders on `today` (the device's own day). Only products with a dated delivery
 * due within the reminder window are read.
 */
export async function readExpiryReminders(
  db: D1Database,
  companyId: string,
  today: string,
): Promise<ExpiryReminder[]> {
  const horizon = addDays(today, USE_SOON_DAYS);
  const due = `SELECT DISTINCT d.product_id FROM inventory_delivery_dates d WHERE d.company_id=? AND d.use_by<=?
    AND NOT EXISTS(SELECT 1 FROM inventory_delivery_clearances k WHERE k.company_id=d.company_id AND k.event_id=d.event_id)`;
  const [products, additions, preference] = await Promise.all([
    db
      .prepare(
        `SELECT b.product_id,b.dimension,b.on_hand_minor,b.version,c.purchase_unit_label,c.purchase_quantity_minor,
        c.stock_unit_id,c.stock_unit_version,u.kind,u.label,u.numerator,u.denominator
        FROM inventory_balances_exact b
        JOIN inventory_config_versions c ON c.company_id=b.company_id AND c.product_id=b.product_id AND c.id=b.config_id
        JOIN product_unit_versions u ON u.company_id=c.company_id AND u.product_id=c.product_id AND u.unit_id=c.stock_unit_id AND u.version=c.stock_unit_version
        JOIN products p ON p.owner=b.company_id AND p.id=b.product_id
        WHERE b.company_id=? AND ${PRODUCT_P_ACTIVE_SQL} AND b.product_id IN (${due})`,
      )
      .bind(companyId, companyId, horizon)
      .all<ProductRow>(),
    db
      .prepare(
        `SELECT e.id,e.product_id,e.dimension,e.effective_at,e.recorded_at,e.quantity_minor,d.use_by,
        k.event_id IS NOT NULL AS cleared
        FROM inventory_events_exact e
        LEFT JOIN inventory_delivery_dates d ON d.company_id=e.company_id AND d.event_id=e.id
        LEFT JOIN inventory_delivery_clearances k ON k.company_id=e.company_id AND k.event_id=e.id
        WHERE e.company_id=? AND e.action IN ('receive','order_receipt') AND e.product_id IN (${due})`,
      )
      .bind(companyId, companyId, horizon)
      .all<AdditionRow>(),
    db
      .prepare('SELECT measurement_system FROM company_preferences WHERE company_id=?')
      .bind(companyId)
      .first<{ measurement_system: MeasurementSystem }>(),
  ]);
  const system = preference?.measurement_system ?? DEFAULT_MEASUREMENT_SYSTEM;
  const reminders: ExpiryReminder[] = [];
  for (const product of products.results) {
    if (!(BigInt(product.on_hand_minor) > BigInt(0))) continue;
    const unit =
      product.kind === 'curated'
        ? curatedUnit(product.stock_unit_id)
        : customUnit({
            companyId,
            productId: product.product_id,
            id: product.stock_unit_id,
            version: product.stock_unit_version,
            label: product.label,
            dimension: product.dimension,
            numerator: product.numerator,
            denominator: product.denominator,
          });
    // Stock added before a change to another kind of measure can't be compared; leave it out.
    const own: StockAddition[] = additions.results
      .filter((row) => row.product_id === product.product_id && row.dimension === product.dimension)
      .map((row) => ({
        eventId: row.id,
        effectiveAt: row.effective_at,
        recordedAt: row.recorded_at,
        addedMinor: row.quantity_minor ?? '0',
        useBy: row.use_by,
        cleared: !!row.cleared,
      }));
    for (const delivery of whatIsLeft(product.on_hand_minor, own)) {
      const kind = expiryKind(delivery.useBy, today);
      if (!kind) continue;
      const amount = amountInUnit(delivery.leftMinor, product.dimension, unit);
      if (amount === '0') continue;
      const left = { dimension: product.dimension, minor: delivery.leftMinor };
      reminders.push({
        kind,
        productId: product.product_id,
        eventId: delivery.eventId,
        receivedAt: delivery.receivedAt,
        useBy: delivery.useBy,
        left,
        leftText: product.purchase_quantity_minor
          ? friendlyContainers(
              left,
              { dimension: product.dimension, minor: product.purchase_quantity_minor },
              product.purchase_unit_label,
            )
          : formatEveryday(left, system),
        waste: {
          expectedVersion: product.version,
          unitId: product.stock_unit_id,
          unitLabel: unit.kind === 'custom' ? unit.label : shortUnitLabel(unit.id),
          amount,
        },
      });
    }
  }
  return sortReminders(reminders);
}
