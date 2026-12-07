// Reviewing stock counts (decision 0013, step S5b). A Staff count saved after "Are you sure?"
// is flagged on the manager's Home; a manager keeps it ("Looks right") or undoes it. Any
// product's latest count can be undone: a correcting count puts stock back where it would be
// without that count (later sales and deliveries still count), and both stay in the history.
import { D1InventoryManagementService, InventoryManagementError } from './d1-inventory-management';
import type { UnitDimension } from './inventory-consumption-contract';
import { formatCanonical } from './inventory-quantities';
import { formatInUnit } from './stock-pack-quantities';

const CANONICAL: Record<UnitDimension, string> = { mass: 'g', volume: 'mL', count: 'each' };

export type CountFlagView = {
  countId: string;
  productId: string;
  counted: string;
  expected: string;
  countedAt: string;
  /** The name tapped, "Skipped", or null when no name was asked. */
  name: string | null;
  device: string | null;
  canUndo: boolean;
};

type ReviewRow = { status: 'open' | 'kept' | 'undone'; undo_count_id: string | null };

async function review(db: D1Database, companyId: string, countId: string) {
  return db
    .prepare(
      'SELECT status,undo_count_id FROM inventory_count_reviews WHERE company_id=? AND count_id=?',
    )
    .bind(companyId, countId)
    .first<ReviewRow>();
}

/** Flagged counts still waiting for a manager, newest first. */
export async function openCountFlags(db: D1Database, companyId: string) {
  const rows = await db
    .prepare(
      `SELECT v.count_id,v.product_id,r.measured_minor,r.estimate_before_minor,r.dimension,r.effective_at,
        n.staff_name,n.skipped,d.name AS device,
        (SELECT x.id FROM inventory_reconciliations x WHERE x.company_id=v.company_id AND x.product_id=v.product_id ORDER BY x.effective_at DESC,x.id LIMIT 1) AS latest_id
      FROM inventory_count_reviews v
      JOIN inventory_reconciliations r ON r.company_id=v.company_id AND r.id=v.count_id
      LEFT JOIN cafe_entry_names n ON n.company_id=v.company_id AND 'count:'||n.operation_id=v.count_id
      LEFT JOIN cafe_devices d ON d.company_id=n.company_id AND d.id=n.device_id
      WHERE v.company_id=? AND v.status='open' ORDER BY r.effective_at DESC LIMIT 50`,
    )
    .bind(companyId)
    .all<{
      count_id: string;
      product_id: string;
      measured_minor: string;
      estimate_before_minor: string;
      dimension: UnitDimension;
      effective_at: string;
      staff_name: string | null;
      skipped: number | null;
      device: string | null;
      latest_id: string;
    }>();
  if (!rows.results.length) return [];
  const records = new Map(
    (await new D1InventoryManagementService(db).read(companyId)).records.map((r) => [
      r.productId,
      r,
    ]),
  );
  return rows.results.map((row): CountFlagView => {
    const record = records.get(row.product_id),
      show = (minor: string) => {
        const quantity = { dimension: row.dimension, minor };
        return record?.measurementUnit && record.dimension === row.dimension
          ? `${formatInUnit(quantity, record.measurementUnit)} ${record.stockUnitLabel}`
          : `${formatCanonical(quantity)} ${CANONICAL[row.dimension]}`;
      };
    return {
      countId: row.count_id,
      productId: row.product_id,
      counted: show(row.measured_minor),
      expected: show(row.estimate_before_minor),
      countedAt: row.effective_at,
      name: row.skipped ? 'Skipped' : row.staff_name,
      device: row.device,
      canUndo: row.latest_id === row.count_id,
    };
  });
}

/** "Looks right": the flag is cleared and the count stays. Saying it twice is fine. */
export async function keepCount(
  db: D1Database,
  input: { companyId: string; countId: string; actor: string },
) {
  const result = await db
    .prepare(
      "UPDATE inventory_count_reviews SET status='kept',reviewed_at=?,reviewed_by=? WHERE company_id=? AND count_id=? AND status='open'",
    )
    .bind(new Date().toISOString(), input.actor, input.companyId, input.countId)
    .run();
  if (result.meta.changes === 1) return { status: 'kept' as const };
  const current = await review(db, input.companyId, input.countId);
  if (!current)
    throw new InventoryManagementError('not_found', 'That count isn’t waiting for review.');
  if (current.status === 'undone')
    throw new InventoryManagementError('already_undone', 'That count was already undone.');
  return { status: 'kept' as const };
}

/**
 * Undo a count with a correcting count. The undo's own operation id makes a resend the same
 * undo; a second, different undo of the same count is refused.
 */
export async function undoCount(
  db: D1Database,
  input: { companyId: string; countId: string; operationId: string; actor: string },
) {
  const undoId = `count:${input.operationId}`;
  const current = await review(db, input.companyId, input.countId);
  if (current?.status === 'undone') {
    if (current.undo_count_id === undoId) return { status: 'undone' as const, undoCountId: undoId };
    throw new InventoryManagementError('already_undone', 'That count was already undone.');
  }
  const count = await db
    .prepare(
      'SELECT product_id,dimension,measured_minor,variance_minor,effective_at,opening FROM inventory_reconciliations WHERE company_id=? AND id=? AND measured_minor IS NOT NULL',
    )
    .bind(input.companyId, input.countId)
    .first<{
      product_id: string;
      dimension: UnitDimension;
      measured_minor: string;
      variance_minor: string | null;
      effective_at: string;
      opening: number;
    }>();
  if (!count) throw new InventoryManagementError('not_found', 'That count wasn’t found.');
  if (count.opening || count.variance_minor === null)
    throw new InventoryManagementError(
      'cannot_undo',
      'The first count of a product can’t be undone. Count it again instead.',
    );
  const latest = await db
    .prepare(
      'SELECT id FROM inventory_reconciliations WHERE company_id=? AND product_id=? ORDER BY effective_at DESC,id LIMIT 1',
    )
    .bind(input.companyId, count.product_id)
    .first<{ id: string }>();
  if (latest?.id !== input.countId)
    throw new InventoryManagementError(
      'not_latest',
      'A later count already replaced this one. Count it again instead.',
    );
  const balance = await db
    .prepare(
      'SELECT dimension,on_hand_minor,version FROM inventory_balances_exact WHERE company_id=? AND product_id=?',
    )
    .bind(input.companyId, count.product_id)
    .first<{ dimension: UnitDimension; on_hand_minor: string; version: number }>();
  if (!balance || balance.dimension !== count.dimension)
    throw new InventoryManagementError(
      'cannot_undo',
      'This product’s stock was set up again since. Count it again instead.',
    );
  // Back to where stock would be without the count: today's amount less what the count changed.
  const target = BigInt(balance.on_hand_minor) - BigInt(count.variance_minor);
  if (target < BigInt(0))
    throw new InventoryManagementError(
      'cannot_undo',
      'Undoing would leave less than none on the shelf. Count it again instead.',
    );
  const at = new Date().toISOString(),
    service = new D1InventoryManagementService(db),
    record = (await service.read(input.companyId)).records.find(
      (r) => r.productId === count.product_id,
    ),
    undone = { dimension: count.dimension, minor: count.measured_minor },
    undoneText =
      record?.measurementUnit && record.dimension === count.dimension
        ? `${formatInUnit(undone, record.measurementUnit)} ${record.stockUnitLabel}`
        : `${formatCanonical(undone)} ${CANONICAL[count.dimension]}`;
  await service.recordCount(
    {
      companyId: input.companyId,
      productId: count.product_id,
      operationId: input.operationId,
      expectedVersion: balance.version,
      actor: input.actor,
      amount: formatCanonical({ dimension: count.dimension, minor: target.toString() }),
      unitId: CANONICAL[count.dimension],
      effectiveAt: at,
      note: `Undoes the count of ${undoneText}`,
    },
    [],
    true,
    [
      db
        .prepare(
          `INSERT INTO inventory_count_reviews(company_id,count_id,product_id,flagged,status,undo_count_id,created_at,reviewed_at,reviewed_by)
          SELECT ?,?,?,0,'undone',?,?,?,? WHERE changes()=1
          ON CONFLICT(company_id,count_id) DO UPDATE SET status='undone',undo_count_id=excluded.undo_count_id,reviewed_at=excluded.reviewed_at,reviewed_by=excluded.reviewed_by
          WHERE inventory_count_reviews.status<>'undone'`,
        )
        .bind(input.companyId, input.countId, count.product_id, undoId, at, at, input.actor),
    ],
  );
  const saved = await review(db, input.companyId, input.countId);
  if (saved?.status !== 'undone' || saved.undo_count_id !== undoId)
    throw new InventoryManagementError(
      'concurrent_update',
      'Inventory changed. Refresh and retry.',
    );
  return { status: 'undone' as const, undoCountId: undoId };
}
