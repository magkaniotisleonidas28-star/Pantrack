import { UserFacingError } from '@/lib/user-facing-error';
import { cloverConfig, cloverConnection } from '@/lib/clover';
import { cloverSyncEnabled, liveImportAllowed } from '@/lib/clover-sync';

/**
 * The pilot café's owner starts sales import from now (decision 0018). Sales
 * before this moment are never read. Starting again keeps the first starting
 * point, so a repeated tap can't pull in or skip sales. Nothing is read from
 * Clover here; the 10-minute check and "Check for sales now" do that.
 */
export async function startPilotImport(
  db: D1Database,
  companyId: string,
  actor: string,
  now = Date.now(),
): Promise<{ startedAt: string; alreadyStarted: boolean }> {
  if (!cloverSyncEnabled()) throw new UserFacingError('Sales import is switched off on this site.');
  const environment = cloverConfig().environment;
  const connection = await cloverConnection(companyId);
  if (!connection) throw new UserFacingError('Connect Clover first.');
  if (environment !== 'production' || !(await liveImportAllowed(companyId, connection)))
    throw new UserFacingError('Starting sales import here is only for the pilot café’s own token.');
  if (connection.lease_until > now)
    throw new UserFacingError('Wait for the current Clover request to finish.');
  const existing = await db
    .prepare('SELECT environment,merchant_id,started_at FROM clover_sync_state WHERE company_id=?')
    .bind(companyId)
    .first<{ environment: string; merchant_id: string; started_at: number }>();
  if (existing?.environment === environment && existing.merchant_id === connection.merchant_id)
    return { startedAt: new Date(existing.started_at).toISOString(), alreadyStarted: true };
  // A starting point for another Clover account or environment is replaced; one
  // for this account saved meanwhile is kept.
  const current = 'EXISTS(SELECT 1 FROM clover_connections WHERE company_id=? AND secret=?)';
  await db.batch([
    db
      .prepare(
        `INSERT INTO clover_sync_state(company_id,environment,merchant_id,started_at,checkpoint,lease_until)
 SELECT ?,?,?,?,?,0 WHERE ${current}
 ON CONFLICT(company_id) DO UPDATE SET environment=excluded.environment,merchant_id=excluded.merchant_id,
 started_at=excluded.started_at,checkpoint=excluded.checkpoint,last_attempt=NULL,last_success=NULL,last_error=NULL
 WHERE NOT (clover_sync_state.environment=excluded.environment AND clover_sync_state.merchant_id=excluded.merchant_id) AND clover_sync_state.lease_until<?`,
      )
      .bind(
        companyId,
        environment,
        connection.merchant_id,
        now,
        now,
        companyId,
        connection.secret,
        now,
      ),
    db
      .prepare(
        `INSERT INTO security_audit(id,company_id,actor,action,target,created)
 SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM clover_sync_state WHERE company_id=? AND environment=? AND merchant_id=? AND started_at=?)`,
      )
      .bind(
        crypto.randomUUID(),
        companyId,
        actor,
        'clover.pilot_import_started',
        '',
        now,
        companyId,
        environment,
        connection.merchant_id,
        now,
      ),
  ]);
  const saved = await db
    .prepare(
      'SELECT started_at FROM clover_sync_state WHERE company_id=? AND environment=? AND merchant_id=?',
    )
    .bind(companyId, environment, connection.merchant_id)
    .first<{ started_at: number }>();
  if (!saved) throw new UserFacingError('The Clover connection changed meanwhile. Try again.');
  return {
    startedAt: new Date(saved.started_at).toISOString(),
    alreadyStarted: saved.started_at !== now,
  };
}
