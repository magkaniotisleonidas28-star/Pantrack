// Expiry dates (R3b, decision 0016): a delivery of a product that keeps for N days is saved
// together with its use-by date, or not at all. A retried delivery adds no second date.
import { InventoryManagementError } from './d1-inventory-management';
import { checkUseBy, validKeepsFor, type UseBy } from './delivery-dates';

export type DeliveryDateInput = Readonly<{
  companyId: string;
  productId: string;
  operationId: string;
  expectedVersion: number;
  effectiveAt: string;
  actor: string;
  useBy?: UseBy;
}>;

type StoredDate = { product_id: string; use_by: string; source: string };

const deliveryEventId = (operationId: string) => 'movement:' + operationId;

/** The product's "Keeps for N days", or null when it has none. */
export async function keepsForDays(
  db: D1Database,
  companyId: string,
  productId: string,
): Promise<number | null> {
  const row = await db
    .prepare(
      "SELECT json_extract(data,'$.keepsForDays') AS days FROM products WHERE owner=? AND id=?",
    )
    .bind(companyId, productId)
    .first<{ days: unknown }>();
  return validKeepsFor(row?.days) ? (row!.days as number) : null;
}

/**
 * Saves a delivery through `write`, adding the use-by date to the same batch. The date's
 * insert is guarded by the stock version the delivery expects, the same guard as the
 * delivery's own event, so the two are saved together or not at all.
 */
export async function withDeliveryDate<T>(
  db: D1Database,
  input: DeliveryDateInput,
  write: (extra: D1PreparedStatement[]) => Promise<T>,
): Promise<T> {
  const eventId = deliveryEventId(input.operationId);
  const replay = await db
    .prepare('SELECT 1 AS found FROM inventory_events_exact WHERE company_id=? AND id=?')
    .bind(input.companyId, eventId)
    .first();
  const extra: D1PreparedStatement[] = [];
  if (!replay) {
    const days = await keepsForDays(db, input.companyId, input.productId);
    if (days === null && input.useBy)
      throw new InventoryManagementError(
        'concurrent_update',
        'This product no longer has a “Keeps for” time. Refresh before saving.',
      );
    if (days !== null && !input.useBy)
      throw new InventoryManagementError(
        'concurrent_update',
        `This product now keeps for ${days} days. Refresh to add its date.`,
      );
    if (days !== null && input.useBy) {
      const problem = checkUseBy(input.useBy, input.effectiveAt, days);
      if (problem) throw new InventoryManagementError('invalid_input', problem);
      extra.push(
        db
          .prepare(
            `INSERT INTO inventory_delivery_dates(company_id,event_id,product_id,use_by,source,keeps_for_days,recorded_by,recorded_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM inventory_balances_exact WHERE company_id=? AND product_id=? AND version=?)`,
          )
          .bind(
            input.companyId,
            eventId,
            input.productId,
            input.useBy.date,
            input.useBy.printed ? 'printed' : 'calculated',
            days,
            input.actor,
            new Date().toISOString(),
            input.companyId,
            input.productId,
            input.expectedVersion,
          ),
      );
    }
  }
  const result = await write(extra);
  // Check what was kept, including a retry or a race with the same reference.
  const stored = await db
    .prepare(
      'SELECT product_id,use_by,source FROM inventory_delivery_dates WHERE company_id=? AND event_id=?',
    )
    .bind(input.companyId, eventId)
    .first<StoredDate>();
  const same = input.useBy
    ? !!stored &&
      stored.product_id === input.productId &&
      stored.use_by === input.useBy.date &&
      stored.source === (input.useBy.printed ? 'printed' : 'calculated')
    : !stored;
  if (!same)
    throw new InventoryManagementError(
      'operation_conflict',
      'This delivery was already saved with a different date.',
    );
  return result;
}

export type ClearanceInput = Readonly<{
  companyId: string;
  productId: string;
  /** The waste entry's operation. */
  operationId: string;
  expectedVersion: number;
  actor: string;
  /** The dated delivery it clears: `movement:<operation id>`. */
  deliveryEventId: string;
}>;

/**
 * R3c: records waste from an expiry reminder through `write`, marking the delivery as cleared in
 * the same batch, guarded by the same stock version as the waste entry. A retry adds nothing.
 */
export async function withClearance<T>(
  db: D1Database,
  input: ClearanceInput,
  write: (extra: D1PreparedStatement[]) => Promise<T>,
): Promise<T> {
  const wasteEventId = deliveryEventId(input.operationId);
  const replay = await db
    .prepare('SELECT 1 AS found FROM inventory_events_exact WHERE company_id=? AND id=?')
    .bind(input.companyId, wasteEventId)
    .first();
  const extra: D1PreparedStatement[] = [];
  if (!replay) {
    const dated = await db
      .prepare('SELECT product_id FROM inventory_delivery_dates WHERE company_id=? AND event_id=?')
      .bind(input.companyId, input.deliveryEventId)
      .first<{ product_id: string }>();
    if (dated?.product_id !== input.productId)
      throw new InventoryManagementError('invalid_input', 'This delivery has no use-by date.');
    const cleared = await db
      .prepare(
        'SELECT 1 AS found FROM inventory_delivery_clearances WHERE company_id=? AND event_id=?',
      )
      .bind(input.companyId, input.deliveryEventId)
      .first();
    if (cleared)
      throw new InventoryManagementError(
        'concurrent_update',
        'This delivery is already recorded as waste. Refresh.',
      );
    extra.push(
      db
        .prepare(
          `INSERT INTO inventory_delivery_clearances(company_id,event_id,product_id,waste_event_id,recorded_by,recorded_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM inventory_balances_exact WHERE company_id=? AND product_id=? AND version=?)`,
        )
        .bind(
          input.companyId,
          input.deliveryEventId,
          input.productId,
          wasteEventId,
          input.actor,
          new Date().toISOString(),
          input.companyId,
          input.productId,
          input.expectedVersion,
        ),
    );
  }
  const result = await write(extra);
  const stored = await db
    .prepare(
      'SELECT event_id FROM inventory_delivery_clearances WHERE company_id=? AND waste_event_id=?',
    )
    .bind(input.companyId, wasteEventId)
    .first<{ event_id: string }>();
  if (stored?.event_id !== input.deliveryEventId)
    throw new InventoryManagementError(
      'operation_conflict',
      'This waste entry was already saved for a different delivery.',
    );
  return result;
}
