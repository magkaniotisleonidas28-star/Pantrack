import { UserFacingError } from '@/lib/user-facing-error';
import { env } from 'cloudflare:workers';
import { database } from '@/db/raw';
import { encrypt, decrypt } from '@/lib/vendor-adapter';
import {
  CloverAccessRefused,
  clearCloverAccessRefused,
  recordCloverAccessRemoved,
} from '@/lib/clover-access';
import { pilotTokenFor, pilotTokenSecret, type PilotTokenSecret } from '@/lib/clover-pilot-token';
import { z } from 'zod';
import { appOrigin } from '@/lib/auth';
export const cloverOrigin = appOrigin;
export const callbackUrl = () => cloverOrigin() + '/api/clover/callback';

export function cloverConfig() {
  const e = env as unknown as Record<string, string | undefined>;
  const environment = e.CLOVER_ENVIRONMENT || 'sandbox';
  if (!['sandbox', 'production'].includes(environment))
    throw new UserFacingError('Invalid Clover environment.');
  return {
    environment,
    clientId: e.CLOVER_CLIENT_ID || '',
    clientSecret: e.CLOVER_CLIENT_SECRET || '',
    ready: !!(e.CLOVER_CLIENT_ID && e.CLOVER_CLIENT_SECRET && e.VENDOR_ENCRYPTION_KEY),
    api:
      environment === 'production' ? 'https://api.clover.com' : 'https://apisandbox.dev.clover.com',
    auth:
      environment === 'production' ? 'https://www.clover.com' : 'https://sandbox.dev.clover.com',
  };
}

const tokens = z.object({
  access_token: z.string().min(1).max(20000),
  refresh_token: z.string().min(1).max(20000),
  access_token_expiration: z.number().positive(),
  refresh_token_expiration: z.number().positive(),
});

export class CloverHttpError extends UserFacingError {
  constructor(
    public readonly status: number,
    /** Seconds Clover asked us to wait (its `retry-after`), when it said. */
    public readonly retryAfter: number | null = null,
  ) {
    super(
      status === 401
        ? 'Clover authorization expired. Reconnect your account.'
        : status === 403
          ? 'Clover permissions are missing. Check the app permissions and reconnect.'
          : status === 429
            ? retryAfter
              ? `Clover asked Pantrack to wait ${retryAfter} seconds. Try again after that.`
              : 'Clover is busy. Wait a moment and try again.'
            : 'Clover could not complete this request. Try again.',
    );
  }
}

/**
 * Clover's limits per token: 16 new requests a second and 5 at once
 * (docs.clover.com, API usage and rate limits). Pantrack runs one Clover job per
 * café at a time (withClover) and spaces its requests under 16 a second.
 */
export const CLOVER_REQUEST_GAP_MS = 70;
/** A "slow down" reply is waited out and retried once if Clover asks for at most this. */
export const CLOVER_RETRY_WAIT_LIMIT_SECONDS = 10;
const CLOVER_DEFAULT_WAIT_SECONDS = 1;
let nextCloverRequestAt = 0;

/** Waits until this Worker's next Clover request may start. */
async function cloverTurn(sleep: (ms: number) => Promise<void>) {
  const start = Math.max(Date.now(), nextCloverRequestAt);
  nextCloverRequestAt = start + CLOVER_REQUEST_GAP_MS;
  // Timers can wake a little early or late (Windows by ~15 ms): check the clock
  // again, and count the next gap from when this request really starts.
  for (let tries = 0; tries < 5; tries++) {
    const left = start - Date.now();
    if (left <= 0) break;
    await sleep(left);
  }
  nextCloverRequestAt = Math.max(nextCloverRequestAt, Date.now() + CLOVER_REQUEST_GAP_MS);
}

/** Clover's `retry-after` in whole seconds, or null when missing or not a number. */
export function cloverRetryAfter(value: string | null) {
  if (value === null || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim());
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Workers rejects redirect:'error'; manual prevents token-bearing requests from following redirects.
export async function cloverJson(
  url: string,
  init: RequestInit = {},
  { sleep = wait }: { sleep?: (ms: number) => Promise<void> } = {},
) {
  for (let attempt = 0; ; attempt++) {
    await cloverTurn(sleep);
    const r = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { 'User-Agent': 'Pantrack/1.0', ...init.headers },
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 429) {
      const asked = cloverRetryAfter(r.headers.get('retry-after'));
      // Retrying before Clover's wait is over makes the wait longer, so wait it
      // out once, then report how long it asks for.
      if (attempt === 0 && (asked ?? 0) <= CLOVER_RETRY_WAIT_LIMIT_SECONDS) {
        await r.body?.cancel();
        await sleep((asked || CLOVER_DEFAULT_WAIT_SECONDS) * 1000);
        continue;
      }
      throw new CloverHttpError(429, asked);
    }
    if (!r.ok) throw new CloverHttpError(r.status);
    const text = await r.text();
    if (text.length > 2000000) throw new UserFacingError('Clover response is too large.');
    return JSON.parse(text) as unknown;
  }
}

export async function tokenExchange(body: object) {
  const c = cloverConfig();
  return tokens.parse(
    await cloverJson(c.api + '/oauth/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, ...body }),
    }),
  );
}

async function refreshTokens(refreshToken: string) {
  const c = cloverConfig(),
    body = JSON.stringify({ client_id: c.clientId, refresh_token: refreshToken });
  const response = await fetch(c.api + '/oauth/v2/refresh', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Pantrack/1.0' },
    body,
    signal: AbortSignal.timeout(15000),
  });
  if (response.ok) return tokens.parse(await response.json());
  if (response.status === 401 && response.headers.get('X-Clover-Recovery-Available') === 'true') {
    try {
      return tokens.parse(
        await cloverJson(c.api + '/oauth/v2/recovery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: c.clientId,
            client_secret: c.clientSecret,
            recovery_token: refreshToken,
          }),
        }),
      );
    } catch (error) {
      if (error instanceof CloverHttpError && error.status === 401) throw new CloverAccessRefused();
      throw error;
    }
  }
  // Clover refused the refresh token: access was removed or revoked (decision 0012, P4).
  if (response.status === 401) throw new CloverAccessRefused();
  throw new UserFacingError('Clover authorization expired. Reconnect your account.');
}

export type Connection = {
  company_id: string;
  merchant_id: string;
  environment: string;
  secret: string;
  connected: string;
  last_checked: string | null;
  lease_until: number;
};

export async function cloverConnection(companyId: string) {
  return database()
    .prepare('SELECT * FROM clover_connections WHERE company_id=?')
    .bind(companyId)
    .first<Connection>();
}

type CloverTokens = z.infer<typeof tokens>;
/**
 * What a connection's encrypted secret holds: Clover sign-in (OAuth) tokens, or
 * for the pilot café only, the fingerprint of its own read-only token
 * (decision 0014). The pilot token itself is never stored.
 */
export type StoredCloverAuth =
  | { kind: 'oauth'; tokens: CloverTokens }
  | { kind: 'pilot_token'; secret: PilotTokenSecret };

export async function storedCloverAuth(connection: Connection): Promise<StoredCloverAuth> {
  const stored = JSON.parse(
    await decrypt(connection.secret, 'clover:' + connection.company_id),
  ) as unknown;
  const pilot = pilotTokenSecret.safeParse(stored);
  return pilot.success
    ? { kind: 'pilot_token', secret: pilot.data }
    : { kind: 'oauth', tokens: tokens.parse(stored) };
}

/** How a connection signs in to Clover, with token expiry times for Clover sign-in. */
export async function cloverAuthSummary(connection: Connection) {
  const auth = await storedCloverAuth(connection);
  if (auth.kind === 'pilot_token') return { authKind: auth.kind };
  return {
    authKind: auth.kind,
    accessTokenExpiresAt: new Date(auth.tokens.access_token_expiration * 1000).toISOString(),
    refreshTokenExpiresAt: new Date(auth.tokens.refresh_token_expiration * 1000).toISOString(),
  };
}

/** How long a menu name lookup waits for a sales check to finish with Clover. */
export const CLOVER_NAME_LOOKUP_WAIT_MS = 20_000;
const LEASE_RETRY_MS = 500;

/**
 * Runs one piece of Clover work while holding the café's Clover lease, which
 * keeps two requests from rotating the same tokens at once. When another
 * request holds it, this waits up to `waitMs` for it to finish (P5 finding:
 * a name lookup during the 10-minute check gave up at once and showed codes).
 */
export async function withClover<T>(
  companyId: string,
  fn: (c: Connection, token: string) => Promise<T>,
  { waitMs = 0 }: { waitMs?: number } = {},
): Promise<T> {
  const db = database(),
    giveUpAt = Date.now() + waitMs;
  let c: Connection | null = null,
    lease = 0;
  for (;;) {
    const now = Date.now();
    lease = now + 120000;
    c = await db
      .prepare(
        'UPDATE clover_connections SET lease_until=? WHERE company_id=? AND lease_until<? RETURNING *',
      )
      .bind(lease, companyId, now)
      .first<Connection>();
    if (c) break;
    if (!(await cloverConnection(companyId))) throw new UserFacingError('Connect Clover first.');
    if (Date.now() + LEASE_RETRY_MS > giveUpAt)
      throw new UserFacingError('Clover is busy with another request. Try again in a moment.');
    await new Promise((resolve) => setTimeout(resolve, LEASE_RETRY_MS));
  }
  try {
    const config = cloverConfig();
    if (c.environment !== config.environment)
      throw new UserFacingError('Clover environment changed. Disconnect and reconnect.');
    const scope = 'clover:' + companyId,
      auth = await storedCloverAuth(c);
    let accessToken: string;
    if (auth.kind === 'pilot_token') {
      // The café's own token has no refresh. A changed or removed pilot secret
      // stops here, before any Clover request (decision 0014).
      accessToken = await pilotTokenFor(companyId, c.merchant_id, auth.secret);
    } else {
      let t = auth.tokens;
      if (t.access_token_expiration * 1000 < Date.now() + 60000) {
        if (t.refresh_token_expiration * 1000 < Date.now()) throw new CloverAccessRefused();
        t = await refreshTokens(t.refresh_token);
        const saved = await db
          .prepare('UPDATE clover_connections SET secret=? WHERE company_id=? AND lease_until=?')
          .bind(await encrypt(JSON.stringify(t), scope), companyId, lease)
          .run();
        if ((saved.meta?.changes ?? (saved as unknown as { changes: number }).changes) !== 1)
          throw new UserFacingError('Clover token rotation could not be saved.');
      }
      accessToken = t.access_token;
    }
    let result: T;
    try {
      result = await fn(c, accessToken);
    } catch (error) {
      // A current access token that Clover rejects has been revoked.
      if (error instanceof CloverHttpError && error.status === 401) throw new CloverAccessRefused();
      throw error;
    }
    await db
      .prepare('UPDATE clover_connections SET last_checked=? WHERE company_id=? AND lease_until=?')
      .bind(new Date().toISOString(), companyId, lease)
      .run();
    await clearCloverAccessRefused(db, companyId);
    return result;
  } catch (error) {
    if (error instanceof CloverAccessRefused)
      await recordCloverAccessRemoved(db, {
        companyId,
        environment: c.environment,
        merchantId: c.merchant_id,
        reason: 'access_refused',
      });
    throw error;
  } finally {
    await db
      .prepare('UPDATE clover_connections SET lease_until=0 WHERE company_id=? AND lease_until=?')
      .bind(companyId, lease)
      .run();
  }
}
