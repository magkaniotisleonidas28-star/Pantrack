import { InvoiceStorageError, R2InvoiceObjects, type InvoiceObjects } from './invoice-files';

// R4f (decision 0017, 4): invoices are kept seven years from the invoice date (their "kept until"
// day), then removed by the 15-minute scheduled job. Removal takes the invoice whole: its files in
// private storage, its lines, readings, reading costs, confirmation and the price changes it
// recorded. Product costs it changed stay with the products. Each removal leaves a record of the
// invoice's id and dates, and the database refuses any removal that isn't recorded, or that comes
// before the kept-until day is over everywhere (the day after it, in UTC, has ended).
//
// The job also finishes deleting the files of an invoice removed by mistake when the person's own
// try couldn't (R4b).

/** At most this many invoices each run, so a run stays well inside the Worker's request limits. */
export const INVOICE_REMOVAL_BATCH = 20;

/** Past this day, by the database's own clock: the kept-until day is over in every time zone. */
const PAST = `date('now','-1 day')`;

export type InvoiceRemovalEnv = { DB?: D1Database; INVOICE_FILES?: R2Bucket };
export type InvoiceRemovalRun = {
  skipped: 'no_storage' | null;
  removed: number;
  filesCleared: number;
  failed: number;
};

type Due = { company_id: string; id: string };

async function objectKeys(db: D1Database, { company_id, id }: Due) {
  const rows = await db
    .prepare('SELECT object_key FROM supplier_invoice_files WHERE company_id=? AND invoice_id=?')
    .bind(company_id, id)
    .all<{ object_key: string }>();
  return rows.results.map((row) => row.object_key);
}

/** One invoice past its date: files first, then every row and the record, all at once. */
async function removeOne(db: D1Database, objects: InvoiceObjects, due: Due, removedAt: string) {
  await objects.remove(await objectKeys(db, due));
  const { company_id: company, id } = due;
  const of = (table: string) =>
    db.prepare(`DELETE FROM ${table} WHERE company_id=? AND invoice_id=?`).bind(company, id);
  const results = await db.batch([
    // The record first (kept if an earlier try left one), which the database checks is due.
    db
      .prepare(
        `INSERT OR IGNORE INTO supplier_invoice_removals(company_id,invoice_id,delivered_on,keep_until,removed_at)
          SELECT company_id,id,delivered_on,keep_until,? FROM supplier_invoices
          WHERE company_id=? AND id=? AND keep_until<${PAST}`,
      )
      .bind(removedAt, company, id),
    // Each table before the ones it points at.
    of('supplier_invoice_price_changes'),
    of('supplier_invoice_confirmations'),
    of('supplier_invoice_line_versions'),
    of('supplier_invoice_readings'),
    of('supplier_invoice_reading_claims'),
    of('supplier_invoice_files'),
    db
      .prepare(
        `DELETE FROM supplier_invoices WHERE company_id=? AND id=? AND EXISTS (SELECT 1
          FROM supplier_invoice_removals r WHERE r.company_id=? AND r.invoice_id=?)`,
      )
      .bind(company, id, company, id),
  ]);
  return results[results.length - 1].meta.changes === 1;
}

/** An invoice removed by mistake whose files a failed try left behind. */
async function clearFiles(db: D1Database, objects: InvoiceObjects, due: Due, clearedAt: string) {
  await objects.remove(await objectKeys(db, due));
  const result = await db
    .prepare(
      `UPDATE supplier_invoices SET files_removed_at=?
        WHERE company_id=? AND id=? AND status='removed' AND files_removed_at IS NULL`,
    )
    .bind(clearedAt, due.company_id, due.id)
    .run();
  return result.meta.changes === 1;
}

export async function removeKeptInvoices(
  db: D1Database,
  objects: InvoiceObjects,
  {
    now = () => new Date(),
    batch = INVOICE_REMOVAL_BATCH,
  }: { now?: () => Date; batch?: number } = {},
): Promise<InvoiceRemovalRun> {
  const run: InvoiceRemovalRun = { skipped: null, removed: 0, filesCleared: 0, failed: 0 };
  const due = await db
    .prepare(
      `SELECT company_id,id FROM supplier_invoices WHERE keep_until<${PAST}
        ORDER BY keep_until,company_id,id LIMIT ?`,
    )
    .bind(batch)
    .all<Due>();
  for (const invoice of due.results) {
    try {
      if (await removeOne(db, objects, invoice, now().toISOString())) run.removed++;
    } catch (error) {
      // Kept for the next run; storage or the database may be back by then.
      if (!(error instanceof InvoiceStorageError))
        console.error(JSON.stringify({ event: 'invoice_removal.error' }));
      run.failed++;
    }
  }
  const left = await db
    .prepare(
      `SELECT company_id,id FROM supplier_invoices WHERE status='removed' AND files_removed_at IS NULL
        ORDER BY removed_at,company_id,id LIMIT ?`,
    )
    .bind(batch)
    .all<Due>();
  for (const invoice of left.results) {
    try {
      if (await clearFiles(db, objects, invoice, now().toISOString())) run.filesCleared++;
    } catch (error) {
      if (!(error instanceof InvoiceStorageError))
        console.error(JSON.stringify({ event: 'invoice_removal.error' }));
      run.failed++;
    }
  }
  return run;
}

/** The scheduled run: nothing without private storage, where no invoice files can be. */
export async function runScheduledInvoiceRemoval(
  env: InvoiceRemovalEnv,
  options?: { now?: () => Date; batch?: number },
): Promise<InvoiceRemovalRun> {
  if (!env.INVOICE_FILES) return { skipped: 'no_storage', removed: 0, filesCleared: 0, failed: 0 };
  if (!env.DB) throw new Error('Invoice removal database unavailable');
  return removeKeptInvoices(env.DB, new R2InvoiceObjects(env.INVOICE_FILES), options);
}
