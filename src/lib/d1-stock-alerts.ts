import { readExpiryReminders } from './d1-expiry-reminders';
import { D1RunOutReports } from './d1-run-out-reports';
import { D1StockLevels } from './d1-stock-levels';
import { PRODUCT_P_ACTIVE_SQL } from './product-removal';
import { projectRunOut, sortAlerts, type StockAlert, type StockAlertsView } from './stock-alerts';
import type { UnitDimension } from './inventory-consumption-contract';

type Clock = { now(): Date };

const NOT_ENOUGH = new Set(['needs_history', 'needs_supplier', 'needs_schedule']);

/**
 * R2b (decision 0015): the café's alerts, worked out each time from existing records: open
 * "We ran out" reports, and products that will probably run out before a delivery could arrive or
 * before the next regular order. R3c (decision 0016) adds expiry reminders for `today`, the
 * device's day. Reads only; there is nothing to store or clear.
 */
export async function readStockAlerts(
  db: D1Database,
  companyId: string,
  options: { clock?: Clock; today?: string } = {},
): Promise<StockAlertsView> {
  const clock = options.clock ?? { now: () => new Date() };
  const now = clock.now();
  const [levels, open, balances, expiry] = await Promise.all([
    new D1StockLevels(db, { clock }).read(companyId),
    new D1RunOutReports(db, { clock }).open(companyId),
    db
      .prepare(
        `SELECT b.product_id,b.dimension,b.on_hand_minor FROM inventory_balances_exact b
        JOIN products p ON p.owner=b.company_id AND p.id=b.product_id
        WHERE b.company_id=? AND ${PRODUCT_P_ACTIVE_SQL} ORDER BY b.product_id`,
      )
      .bind(companyId)
      .all<{ product_id: string; dimension: UnitDimension; on_hand_minor: string }>(),
    readExpiryReminders(db, companyId, options.today ?? now.toISOString().slice(0, 10)),
  ]);
  const alerts: StockAlert[] = [];
  let notEnoughToSay = 0;
  for (const balance of balances.results) {
    const productId = balance.product_id;
    const reports = open.filter((report) => report.productId === productId);
    if (reports.length) {
      // One alert per product: a report outranks any projection.
      alerts.push({
        kind: 'ran_out',
        productId,
        reportedAt: reports[0].reportedAt,
        reports: reports.length,
        daysLeft: null,
        runOutAt: null,
        supplierName: null,
        deliveryDays: null,
        orderEveryDays: null,
      });
      continue;
    }
    if (!(Number(balance.on_hand_minor) > 0)) continue;
    const suggestion = levels.suggestions.find((s) => s.productId === productId);
    if (!suggestion || NOT_ENOUGH.has(suggestion.status)) {
      notEnoughToSay++;
      continue;
    }
    if (
      suggestion.status !== 'suggested' ||
      !suggestion.perDay ||
      suggestion.perDay.dimension !== balance.dimension
    )
      continue;
    const projection = projectRunOut({
      onHandMinor: balance.on_hand_minor,
      perDayMinor: suggestion.perDay.minor,
      schedules: levels.schedules[productId] ?? [],
      now,
    });
    if (!projection?.kind) continue;
    alerts.push({
      kind: projection.kind,
      productId,
      reportedAt: null,
      reports: 0,
      daysLeft: projection.daysLeft,
      runOutAt: projection.runOutAt,
      supplierName: projection.supplier.supplierName,
      deliveryDays: projection.supplier.deliveryDays,
      orderEveryDays: projection.supplier.orderEveryDays,
    });
  }
  return { alerts: sortAlerts(alerts), notEnoughToSay, expiry };
}
