import { readStockAlerts } from './d1-stock-alerts';
import { PRODUCT_P_ACTIVE_SQL } from './product-removal';
import { validTimeZone } from './po-cart-spending-limits-contract';
import { wallTime, zonedInstant } from './po-draft-schedule-contract';
import {
  MAX_ATTEMPTS,
  SUMMARY_CLAIM_MS,
  StockSummaryReceipts,
  type SummaryReceipt,
} from './d1-stock-summary-receipts';
import {
  readSummaryCafe,
  summaryCafeSelect,
  usableSummaryConsent,
  type SummaryCafe,
} from './d1-stock-summary-settings';
import {
  renderStockSummary,
  sendStockSummary,
  stockSummaryConfig,
  summaryRecipientInScope,
  type StockSummaryEnv,
} from './stock-summary-mail';
import type { StockSummaryOutcome } from './stock-summary-contract';

type SummaryConfig = NonNullable<ReturnType<typeof stockSummaryConfig>>;
type SummaryLog = {
  event: 'stock_summary.receipt';
  reference: string;
  outcome: StockSummaryOutcome;
  reason: string;
};

function dueMorning(cafe: SummaryCafe, at: number) {
  const zone = cafe.time_zone;
  if (!zone || !validTimeZone(zone) || !cafe.zone_created_at || cafe.changed_at === null)
    return null;
  const local = wallTime(at, zone);
  const date = local.slice(0, 10);
  const time = local.slice(11);
  if (time < '07:00' || time >= '08:30') return null;
  if (
    (cafe.zone_version ?? 0) > 1 &&
    date <= wallTime(Date.parse(cafe.zone_created_at), zone).slice(0, 10)
  )
    return null;
  const morning = zonedInstant(date, '07:00', zone);
  const cutoff = zonedInstant(date, '08:30', zone);
  if (at < morning || at >= cutoff || cafe.changed_at >= morning) return null;
  return { date, cutoff };
}

function blocked(cafe: SummaryCafe | null, row: SummaryReceipt, env: StockSummaryEnv, now: number) {
  if (!cafe || !usableSummaryConsent(cafe) || row.settings_version !== cafe.version)
    return 'consent_changed';
  if (row.zone_version !== cafe.zone_version) return 'zone_changed';
  if (now >= row.cutoff_at) return 'window_closed';
  if (!stockSummaryConfig(env) || !summaryRecipientInScope(env, cafe.company_id, cafe.email!))
    return 'sending_paused';
  if (row.attempts >= MAX_ATTEMPTS) return 'attempts_exhausted';
  return null;
}

async function productNames(db: D1Database, company: string, ids: string[]) {
  const result = await db
    .prepare(
      `
    SELECT p.id, json_extract(p.data,'$.name') AS name FROM products p
    WHERE p.owner=? AND ${PRODUCT_P_ACTIVE_SQL} AND p.id IN (${ids.map(() => '?').join(',')})
  `,
    )
    .bind(company, ...ids)
    .all<{ id: string; name: string }>();
  return new Map(result.results.map(({ id, name }) => [id, name]));
}

async function providerFingerprint(key: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function runScheduledStockSummary(
  env: StockSummaryEnv,
  tick: number,
  {
    now = Date.now,
    request = fetch,
    log = (entry) => console.log(JSON.stringify(entry)),
  }: { now?: () => number; request?: typeof fetch; log?: (entry: SummaryLog) => void } = {},
) {
  const db = env.DB;
  if (!db) throw new Error('Stock summary database unavailable');
  const receipts = new StockSummaryReceipts(db);
  const close = async (
    row: SummaryReceipt,
    outcome: Exclude<StockSummaryOutcome, 'pending'>,
    reason: string,
    id?: string,
  ) => {
    if (await receipts.close(row, now(), outcome, reason, id))
      log({ event: 'stock_summary.receipt', reference: row.id, outcome, reason });
  };
  const stop = (row: SummaryReceipt, reason: string) =>
    close(
      row,
      row.uncertain ? 'held' : row.attempts || row.reason === 'check_failed' ? 'failed' : 'skipped',
      reason,
    );

  // Expired or superseded receipts also close after site pause, opt-out or a missed retry tick.
  const pending = await receipts.pending(now());
  for (const row of pending.results) {
    const cafe = await readSummaryCafe(db, row.company_id);
    const reason = blocked(cafe, row, env, now());
    if (!reason) continue;
    const claim = await receipts.reclaimForClosing(row, now());
    if (claim) await stop(claim, reason);
  }

  const config = stockSummaryConfig(env);
  if (!config) return;
  const fingerprint = await providerFingerprint(config.key);
  const cafes = await db
    .prepare(
      `${summaryCafeSelect}
    WHERE s.enabled=1 AND s.invalidated=0 AND (? IS NULL OR c.id=?)
  `,
    )
    .bind(
      env.PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY ?? null,
      env.PANTRACK_STOCK_SUMMARY_TRIAL_COMPANY ?? null,
    )
    .all<SummaryCafe>();

  for (const cafe of cafes.results) {
    if (!usableSummaryConsent(cafe) || !summaryRecipientInScope(env, cafe.company_id, cafe.email!))
      continue;
    const at = now();
    const due = dueMorning(cafe, at);
    if (!due) continue;
    const claim = await receipts.claim({
      company: cafe.company_id,
      ...due,
      at,
      tick,
      settings: cafe.version!,
      zone: cafe.zone_version!,
    });
    if (!claim) continue;

    let frozen: { payload: string; fingerprint: string };
    try {
      if (claim.payload) {
        frozen = JSON.parse(claim.payload);
      } else {
        const view = await readStockAlerts(db, cafe.company_id, {
          clock: { now: () => new Date(at) },
        });
        if (!view.alerts.length) {
          if (await receipts.noAlerts(claim, now())) {
            log({
              event: 'stock_summary.receipt',
              reference: claim.id,
              outcome: 'no_alerts',
              reason: 'quiet',
            });
          } else {
            await receipts.release(claim, 'check_superseded');
          }
          continue;
        }
        const names = await productNames(
          db,
          cafe.company_id,
          view.alerts.slice(0, 5).map((alert) => alert.productId),
        );
        const mail = renderStockSummary({
          ...config,
          to: cafe.email!,
          companyId: cafe.company_id,
          timeZone: cafe.time_zone!,
          view,
          names,
        });
        frozen = { payload: JSON.stringify(mail), fingerprint };
      }
    } catch {
      await receipts.release(claim, 'check_failed');
      log({
        event: 'stock_summary.receipt',
        reference: claim.id,
        outcome: 'pending',
        reason: 'check_failed',
      });
      continue;
    }

    const matchesConfig = (current: SummaryConfig | null) =>
      current?.key === config.key &&
      current.origin === config.origin &&
      current.from === config.from &&
      summaryRecipientInScope(env, cafe.company_id, cafe.email!);
    if (frozen.fingerprint !== fingerprint || !matchesConfig(stockSummaryConfig(env))) {
      await stop(claim, 'sending_config_changed');
      continue;
    }
    const attemptAt = now();
    if (dueMorning(cafe, attemptAt)?.date !== due.date || attemptAt >= claim.claim_until) {
      await receipts.release(claim, 'check_superseded');
      continue;
    }
    if (!(await receipts.authorize(claim, attemptAt, tick, JSON.stringify(frozen)))) {
      await receipts.release(claim, 'check_superseded');
      continue;
    }
    // No asynchronous work between this final clock/config check and the provider request.
    const dispatchAt = now();
    if (
      dispatchAt >= due.cutoff ||
      dispatchAt >= attemptAt + SUMMARY_CLAIM_MS ||
      !matchesConfig(stockSummaryConfig(env))
    ) {
      await stop(claim, 'authorization_expired');
      continue;
    }
    const result = await sendStockSummary(config.key, claim.id, frozen.payload, request);
    if (result.kind === 'accepted') {
      await close(claim, 'accepted', 'provider_accepted', result.id);
      continue;
    }
    const uncertain = !!claim.uncertain || result.kind === 'unknown';
    const reason =
      result.kind === 'unknown'
        ? 'acceptance_unknown'
        : result.kind === 'rejected'
          ? 'provider_rejected'
          : 'provider_throttled';
    if (
      result.kind === 'rejected' ||
      claim.attempts + 1 >= MAX_ATTEMPTS ||
      now() >= claim.cutoff_at
    )
      await close(claim, uncertain ? 'held' : 'failed', reason);
    else await receipts.release(claim, reason, uncertain);
  }
}
