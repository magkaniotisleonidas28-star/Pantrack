// R4e (decision 0017, 5): each café's $10 a month cap on reading invoices. Reading is on whenever
// a reader is set up on the server (the owner chose no switch, 2026-12-10). A reading first claims a reserve against the month (in one statement, so readings started at the
// same moment can't pass the cap together), then settles once with what it cost; a failed
// reading keeps its reserve, since it may have been billed. The database refuses a claim past the
// cap, even past this code.
import {
  INVOICE_READING_CAP_MICRO_USD,
  INVOICE_READING_RESERVE_MICRO_USD,
  readingMonthStart,
  type InvoiceReadingUsage,
} from './supplier-invoice-contract';

export type ReadingClaim = 'claimed' | 'cap_reached' | 'exists';
export type ReadingCost = {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMicroUsd: number;
};

const whole = (value: number) => Math.max(0, Math.trunc(value) || 0);
const month = (now: string) => readingMonthStart(new Date(now)).slice(0, 7);

export class D1InvoiceReading {
  constructor(
    private readonly db: D1Database,
    private readonly options: { clock?: { now(): Date } } = {},
  ) {}
  private now() {
    return (this.options.clock?.now() ?? new Date()).toISOString();
  }

  /** What this month's readings cost so far, counting reserves still held. */
  private async spent(companyId: string, now: string) {
    const row = await this.db
      .prepare(
        `SELECT COALESCE(SUM(cost_micro_usd),0) AS spent FROM supplier_invoice_reading_claims
          WHERE company_id=? AND substr(claimed_at,1,7)=?`,
      )
      .bind(companyId, month(now))
      .first<{ spent: number }>();
    return Number(row?.spent ?? 0);
  }

  /** This month's spending, for the server's checks; the app never shows it (developers track it). */
  async usage(companyId: string, connected: boolean): Promise<InvoiceReadingUsage> {
    const now = this.now();
    const spentMicroUsd = await this.spent(companyId, now);
    return {
      connected,
      spentMicroUsd,
      capMicroUsd: INVOICE_READING_CAP_MICRO_USD,
      limitReached:
        spentMicroUsd + INVOICE_READING_RESERVE_MICRO_USD > INVOICE_READING_CAP_MICRO_USD,
      monthStart: readingMonthStart(new Date(now)),
    };
  }

  /**
   * Holds the reserve for one reading, only while the month has room. `exists`:
   * this reading id already has a claim (an earlier try is still reading, or stopped part-way).
   */
  async claim(input: {
    companyId: string;
    readingId: string;
    invoiceId: string;
    reader: string;
    actor: string;
  }): Promise<ReadingClaim> {
    const now = this.now();
    const claimed = await this.db
      .prepare(
        `INSERT OR IGNORE INTO supplier_invoice_reading_claims(company_id,reading_id,invoice_id,reader,claimed_by,claimed_at,status,cost_micro_usd)
          SELECT ?,?,?,?,?,?,'pending',?
          WHERE (SELECT COALESCE(SUM(cost_micro_usd),0) FROM supplier_invoice_reading_claims
                  WHERE company_id=? AND substr(claimed_at,1,7)=?)+?<=?`,
      )
      .bind(
        input.companyId,
        input.readingId,
        input.invoiceId,
        input.reader,
        input.actor,
        now,
        INVOICE_READING_RESERVE_MICRO_USD,
        input.companyId,
        month(now),
        INVOICE_READING_RESERVE_MICRO_USD,
        INVOICE_READING_CAP_MICRO_USD,
      )
      .run();
    if (claimed.meta.changes === 1) return 'claimed';
    const earlier = await this.db
      .prepare(
        'SELECT 1 AS found FROM supplier_invoice_reading_claims WHERE company_id=? AND reading_id=?',
      )
      .bind(input.companyId, input.readingId)
      .first();
    return earlier ? 'exists' : 'cap_reached';
  }

  /**
   * Settles a claim once: what the reading cost, or its reserve when it failed. `notSent`: the
   * reader refused before sending anything, so nothing was billed.
   */
  settle(
    companyId: string,
    readingId: string,
    outcome: 'read' | 'failed',
    cost: ReadingCost | null,
    notSent = false,
  ): D1PreparedStatement {
    return this.db
      .prepare(
        `UPDATE supplier_invoice_reading_claims SET status=?,provider=?,model=?,input_tokens=?,output_tokens=?,
          cost_micro_usd=?,settled_at=? WHERE company_id=? AND reading_id=? AND status='pending'`,
      )
      .bind(
        outcome,
        cost?.provider ?? null,
        cost?.model ?? null,
        cost ? whole(cost.inputTokens) : null,
        cost ? whole(cost.outputTokens) : null,
        // A failed reading may still have been billed, so its reserve stays counted.
        notSent
          ? 0
          : outcome === 'failed' || !cost
            ? INVOICE_READING_RESERVE_MICRO_USD
            : whole(cost.costMicroUsd),
        this.now(),
        companyId,
        readingId,
      );
  }
}
