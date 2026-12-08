// How much of each product was thrown away recently (costs step C2). Waste is kept in the stock
// history as negative amounts, for both single products and café items; corrections that put
// waste back are positive, so the sum is what was really lost. Changes nothing.
import type { UnitDimension } from './inventory-consumption-contract';

export const WASTE_WINDOW_DAYS = 7;

export type WasteTotals = Readonly<{
  since: string;
  /** Wasted amounts in minor units (millionths of a g or mL, or items), as positive strings. */
  products: ReadonlyArray<{ productId: string; dimension: UnitDimension; minor: string }>;
}>;

export async function readWasteTotals(
  db: D1Database,
  companyId: string,
  now = new Date(),
): Promise<WasteTotals> {
  const since = new Date(now.getTime() - WASTE_WINDOW_DAYS * 86_400_000).toISOString();
  const rows = await db
    .prepare(
      `SELECT product_id,dimension,SUM(CAST(quantity_minor AS INTEGER)) AS total
      FROM inventory_events_exact
      WHERE company_id=? AND action='waste' AND effective_at>=? AND effective_at<=?
      GROUP BY product_id,dimension ORDER BY product_id`,
    )
    .bind(companyId, since, now.toISOString())
    .all<{ product_id: string; dimension: UnitDimension; total: number | string }>();
  return {
    since,
    products: rows.results
      .map((row) => ({
        productId: row.product_id,
        dimension: row.dimension,
        // Negative means taken off stock; anything put back nets out.
        minor: String(-BigInt(row.total)),
      }))
      .filter((row) => BigInt(row.minor) > BigInt(0)),
  };
}
