import { sessionLevel } from './session-level';
import type { AuthUser } from './auth';
import { validTimeZone } from './po-cart-spending-limits-contract';
import {
  stockSummaryConfig,
  summaryEmailAddress,
  summaryRecipientInScope,
  type StockSummaryEnv,
} from './stock-summary-mail';
import type { StockSummaryOutcome, StockSummaryStatus } from './stock-summary-contract';

export type SummaryCafe = {
  company_id: string;
  version: number | null;
  enabled: number | null;
  invalidated: number | null;
  owner_id: string | null;
  email: string | null;
  changed_at: number | null;
  current_owner: string | null;
  current_email: string | null;
  zone_version: number | null;
  time_zone: string | null;
  zone_created_at: string | null;
};

// Pantrack records verified provider identities in auth_users. Count owner memberships
// independently so even a second owner without a verified address makes the café ambiguous.
export const summaryCafeFrom = `
  FROM companies c
  LEFT JOIN stock_summary_settings s ON s.company_id=c.id
  LEFT JOIN memberships m ON m.company_id=c.id AND m.role='owner'
    AND (SELECT COUNT(*) FROM memberships WHERE company_id=c.id AND role='owner')=1
  LEFT JOIN auth_users u ON u.id=m.user_id AND u.verified_at>0 AND u.recovery_id IS NULL
  LEFT JOIN company_time_zones z ON z.company_id=c.id
    AND z.version=(SELECT MAX(version) FROM company_time_zones WHERE company_id=c.id)
`;

export const summaryCafeSelect = `
  SELECT c.id AS company_id, s.version, s.enabled, s.invalidated, s.owner_id, s.email, s.changed_at,
    u.id AS current_owner, u.email AS current_email, z.version AS zone_version, z.time_zone,
    z.created_at AS zone_created_at
  ${summaryCafeFrom}
`;

// Use inside the write itself: a read made earlier cannot authorize a provider attempt.
export const currentSummaryConsent = `
  SELECT 1 ${summaryCafeFrom}
  WHERE c.id=? AND s.version=? AND s.enabled=1 AND s.invalidated=0
    AND s.owner_id=u.id AND s.email=u.email AND z.version=?
`;

export function usableSummaryConsent(cafe: SummaryCafe) {
  return (
    cafe.enabled === 1 &&
    cafe.invalidated === 0 &&
    cafe.owner_id !== null &&
    cafe.current_owner === cafe.owner_id &&
    summaryEmailAddress(cafe.current_email) &&
    cafe.current_email === cafe.email
  );
}

export function readSummaryCafe(db: D1Database, companyId: string) {
  return db.prepare(`${summaryCafeSelect} WHERE c.id=?`).bind(companyId).first<SummaryCafe>();
}

function isSummaryOwner(db: D1Database, companyId: string, actor: string) {
  return db
    .prepare("SELECT 1 FROM memberships WHERE company_id=? AND user_id=? AND role='owner'")
    .bind(companyId, actor)
    .first();
}

export async function summaryStatus(
  db: D1Database,
  cafe: SummaryCafe,
  actor: Pick<AuthUser, 'userId' | 'level'>,
  env: StockSummaryEnv,
): Promise<StockSummaryStatus | null> {
  if (sessionLevel(actor) !== 'owner' || !(await isSummaryOwner(db, cafe.company_id, actor.userId)))
    return null;
  const ownerEmail =
    cafe.current_owner === actor.userId && summaryEmailAddress(cafe.current_email)
      ? cafe.current_email
      : null;
  const last = await db
    .prepare(
      `
    SELECT id,local_date,outcome FROM stock_summary_receipts
    WHERE company_id=? ORDER BY local_date DESC LIMIT 1
  `,
    )
    .bind(cafe.company_id)
    .first<{ id: string; local_date: string; outcome: StockSummaryOutcome }>();
  return {
    version: cafe.version ?? 0,
    enabled: !!cafe.enabled,
    needsConfirmation: !!cafe.enabled && !usableSummaryConsent(cafe),
    ownerEmail,
    timeZone:
      cafe.zone_version && cafe.time_zone && validTimeZone(cafe.time_zone)
        ? { name: cafe.time_zone, version: cafe.zone_version }
        : null,
    sendingAvailable:
      !!stockSummaryConfig(env) &&
      !!ownerEmail &&
      summaryRecipientInScope(env, cafe.company_id, ownerEmail),
    lastCheck: last ? { reference: last.id, date: last.local_date, outcome: last.outcome } : null,
  };
}

export async function saveSummaryConsent(
  db: D1Database,
  input: { companyId: string; expectedVersion: number; enabled: boolean },
  cafe: SummaryCafe,
  actor: Pick<AuthUser, 'userId' | 'level'>,
  at: number,
) {
  if (sessionLevel(actor) !== 'owner') return false;
  const result = await db
    .prepare(
      `
    INSERT INTO stock_summary_settings(company_id,version,enabled,owner_id,email,actor,changed_at)
    SELECT c.id,?,?,?,?,?,? ${summaryCafeFrom}
    WHERE c.id=? AND COALESCE(s.version,0)=?
      AND EXISTS (SELECT 1 FROM memberships WHERE company_id=c.id AND user_id=? AND role='owner')
      AND (?=0 OR (u.id=? AND u.email=? AND z.version=?))
    ON CONFLICT(company_id) DO UPDATE SET version=excluded.version, enabled=excluded.enabled,
      invalidated=0, owner_id=excluded.owner_id, email=excluded.email, actor=excluded.actor,
      changed_at=excluded.changed_at
    RETURNING version
  `,
    )
    .bind(
      input.expectedVersion + 1,
      Number(input.enabled),
      input.enabled ? actor.userId : null,
      input.enabled ? cafe.current_email : null,
      actor.userId,
      at,
      input.companyId,
      input.expectedVersion,
      actor.userId,
      Number(input.enabled),
      actor.userId,
      cafe.current_email,
      cafe.zone_version,
    )
    .first();
  return result !== null;
}
