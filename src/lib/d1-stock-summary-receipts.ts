import { currentSummaryConsent } from './d1-stock-summary-settings';
import type { StockSummaryOutcome } from './stock-summary-contract';

export type SummaryReceipt = {
  id: string;
  company_id: string;
  local_date: string;
  settings_version: number;
  zone_version: number;
  cutoff_at: number;
  claim_id: string;
  claim_until: number;
  attempts: number;
  uncertain: number;
  last_tick: number | null;
  last_attempt_at: number | null;
  payload: string | null;
  reason: string | null;
};

export const SUMMARY_CLAIM_MS = 120_000;
const TICK_MS = 900_000;
export const MAX_ATTEMPTS = 3;

export class StockSummaryReceipts {
  constructor(private db: D1Database) {}

  pending(at: number) {
    return this.db
      .prepare(
        `
      SELECT * FROM stock_summary_receipts WHERE outcome='pending' AND claim_until<=?
    `,
      )
      .bind(at)
      .all<SummaryReceipt>();
  }

  claim(input: {
    company: string;
    date: string;
    settings: number;
    zone: number;
    at: number;
    cutoff: number;
    tick: number;
  }) {
    const claim = crypto.randomUUID();
    return this.db
      .prepare(
        `
      INSERT INTO stock_summary_receipts(company_id,local_date,id,settings_version,zone_version,
        checked_at,cutoff_at,outcome,claim_id,claim_until)
      SELECT ?,?,?,?,?,?,?,'pending',?,?
      WHERE EXISTS (${currentSummaryConsent})
      AND NOT EXISTS (
        SELECT 1 FROM stock_summary_receipts WHERE company_id=? AND local_date>?
      )
      ON CONFLICT(company_id,local_date) DO UPDATE SET
        claim_id=excluded.claim_id, claim_until=excluded.claim_until
      WHERE outcome='pending' AND claim_until<=excluded.checked_at
        AND settings_version=excluded.settings_version AND zone_version=excluded.zone_version
        AND attempts<? AND (last_tick IS NULL OR
          (last_tick<? AND last_attempt_at / ${TICK_MS} < excluded.checked_at / ${TICK_MS}))
      RETURNING *
    `,
      )
      .bind(
        input.company,
        input.date,
        crypto.randomUUID(),
        input.settings,
        input.zone,
        input.at,
        input.cutoff,
        claim,
        input.at + SUMMARY_CLAIM_MS,
        input.company,
        input.settings,
        input.zone,
        input.company,
        input.date,
        MAX_ATTEMPTS,
        input.tick,
      )
      .first<SummaryReceipt>();
  }

  reclaimForClosing(row: SummaryReceipt, at: number) {
    return this.db
      .prepare(
        `
      UPDATE stock_summary_receipts SET claim_id=?,claim_until=?
      WHERE id=? AND outcome='pending' AND claim_until<=? RETURNING *
    `,
      )
      .bind(crypto.randomUUID(), at + SUMMARY_CLAIM_MS, row.id, at)
      .first<SummaryReceipt>();
  }

  async authorize(row: SummaryReceipt, at: number, tick: number, frozen: string) {
    const result = await this.db
      .prepare(
        `
      UPDATE stock_summary_receipts SET payload=COALESCE(payload,?), attempts=attempts+1,
        first_attempt_at=COALESCE(first_attempt_at,?), last_attempt_at=?, last_tick=?,
        uncertain=1, reason='request_authorized', claim_until=?
      WHERE id=? AND claim_id=? AND outcome='pending' AND claim_until>? AND cutoff_at>?
        AND attempts<? AND (last_tick IS NULL OR last_tick<?)
        AND EXISTS (${currentSummaryConsent})
    `,
      )
      .bind(
        frozen,
        at,
        at,
        tick,
        at + SUMMARY_CLAIM_MS,
        row.id,
        row.claim_id,
        at,
        at,
        MAX_ATTEMPTS,
        tick,
        row.company_id,
        row.settings_version,
        row.zone_version,
      )
      .run();
    return result.meta.changes === 1;
  }

  async noAlerts(row: SummaryReceipt, at: number) {
    const result = await this.db
      .prepare(
        `
      UPDATE stock_summary_receipts SET outcome='no_alerts',completed_at=?,claim_id=NULL,claim_until=0
      WHERE id=? AND claim_id=? AND outcome='pending' AND claim_until>? AND cutoff_at>?
        AND EXISTS (${currentSummaryConsent})
    `,
      )
      .bind(
        at,
        row.id,
        row.claim_id,
        at,
        at,
        row.company_id,
        row.settings_version,
        row.zone_version,
      )
      .run();
    return result.meta.changes === 1;
  }

  async close(
    row: SummaryReceipt,
    at: number,
    outcome: Exclude<StockSummaryOutcome, 'pending'>,
    reason: string,
    messageId: string | null = null,
  ) {
    const result = await this.db
      .prepare(
        `
      UPDATE stock_summary_receipts SET outcome=?,reason=?,message_id=?,completed_at=?,
        payload=NULL,claim_id=NULL,claim_until=0
      WHERE id=? AND claim_id=? AND outcome='pending'
    `,
      )
      .bind(outcome, reason, messageId, at, row.id, row.claim_id)
      .run();
    return result.meta.changes === 1;
  }

  async release(row: SummaryReceipt, reason: string, uncertain = !!row.uncertain) {
    await this.db
      .prepare(
        `
      UPDATE stock_summary_receipts SET claim_id=NULL,claim_until=0,reason=?,uncertain=?
      WHERE id=? AND claim_id=? AND outcome='pending'
    `,
      )
      .bind(reason, Number(uncertain), row.id, row.claim_id)
      .run();
  }
}
