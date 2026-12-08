import { UserFacingError } from '@/lib/user-facing-error';
import type { Level } from '@/lib/session-level';
import { SessionUnavailableError } from '@/lib/auth-availability';
import { env } from 'cloudflare:workers';
import { database } from '@/db/raw';
import { z } from 'zod';
import { type AuthenticationFence } from '@/lib/auth-session-fence';

export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  fullName: string | null;
  sessionHash?: string;
  sessionEpoch?: number;
  reauthenticatedAt?: number;
  recovery?: boolean;
  /** Caps what the session may do in a café (decision 0013); see session-level.ts. */
  level: Level;
  /** Set for a café device (cafe-devices.ts): it is signed in to this one café only. */
  deviceId?: string;
  deviceCompanyId?: string;
  deviceKind?: 'tablet' | 'personal';
  /** When a device opened by a PIN falls back to Staff, if nothing else happens first. */
  deviceLockAt?: number;
};

const encoder = new TextEncoder();
const settings = () => env as unknown as Record<string, string | undefined>;

export function appOrigin() {
  const value = settings().APP_ORIGIN;
  if (!value) throw new UserFacingError('Authentication is not configured.');
  const url = new URL(value);
  if (
    url.origin !== value ||
    (url.protocol !== 'https:' &&
      ![
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        ...(settings().PANTRACK_USABILITY_PREVIEW === 'enabled' ? ['http://127.0.0.1:5177'] : []),
      ].includes(value))
  )
    throw new UserFacingError('Invalid application origin.');
  return value;
}

export function csrf(req: Request) {
  // Origin is required even without Fetch Metadata. JSON prevents HTML forms.
  return (
    req.headers.get('origin') === new URL(req.url).origin &&
    req.headers.get('sec-fetch-site') !== 'cross-site' &&
    req.headers.get('content-type')?.split(';')[0].trim() === 'application/json'
  );
}

export function cookieValue(headers: Headers, name: string) {
  const values = (headers.get('cookie') || '')
    .split(';')
    .map((x) => x.trim())
    .filter((x) => x.startsWith(name + '='));
  return values.length === 1 ? values[0].slice(name.length + 1) : '';
}

export function sessionCookie(token: string, seconds: number, origin = appOrigin()) {
  return `${origin.startsWith('https:') ? '__Host-pantrack' : 'pantrack_local'}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor(seconds))}${origin.startsWith('https:') ? '; Secure' : ''}`;
}

export function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');
}

export async function hash(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('');
}

async function encryptionKey() {
  const secret = settings().AUTH_ENCRYPTION_KEY || '';
  if (!/^[a-fA-F0-9]{64}$/.test(secret))
    throw new UserFacingError('Authentication encryption is not configured.');
  return crypto.subtle.importKey(
    'raw',
    Uint8Array.from(secret.match(/../g)!, (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
}

async function seal(value: string, scope: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(scope) },
    await encryptionKey(),
    encoder.encode(value),
  );
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)));
}

async function unseal(value: string, scope: string) {
  const data = Uint8Array.from(atob(value), (x) => x.charCodeAt(0));
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: encoder.encode(scope) },
      await encryptionKey(),
      data.slice(12),
    ),
  );
}

export class AuthProviderError extends UserFacingError {
  constructor(
    message: string,
    public readonly uncertain: boolean,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export async function supabase(
  path: string,
  body?: unknown,
  token?: string,
  method = body === undefined ? 'GET' : 'POST',
) {
  const e = settings(),
    url = e.SUPABASE_URL,
    key = e.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))
    throw new UserFacingError('Authentication is not configured.');
  const response = await fetch(url + '/auth/v1' + path, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: key,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok)
    throw new AuthProviderError(
      response.status === 429
        ? 'Too many attempts. Please wait before retrying.'
        : 'Authentication failed. Check your credentials or request a new link.',
      response.status >= 500 || response.status < 400,
      response.status,
    );
  return response.status === 204 ? {} : await response.json();
}

const verifiedUser = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  email_confirmed_at: z.string().min(1),
  is_anonymous: z.boolean().optional(),
  user_metadata: z.object({ full_name: z.string().optional() }).passthrough().optional(),
});

/** The provider's identity; a session adds its level. */
export async function verifyToken(token: string): Promise<Omit<AuthUser, 'level'>> {
  const u = verifiedUser.parse(await supabase('/user', undefined, token));
  if (u.is_anonymous)
    throw new AuthProviderError('Confirm your email before signing in.', false, 403);
  return {
    userId: u.id,
    email: u.email.toLowerCase(),
    displayName: u.user_metadata?.full_name || u.email,
    fullName: u.user_metadata?.full_name || null,
  };
}

/** A password check for one operation. The provider session never replaces a café device. */
export async function confirmAccountPassword(
  account: Pick<AuthUser, 'userId' | 'email'>,
  password: string,
): Promise<boolean> {
  try {
    const result = await supabase('/token?grant_type=password', { email: account.email, password });
    const token = z
      .object({ access_token: z.string().min(1).max(20000) })
      .parse(result).access_token;
    const verified = await verifyToken(token);
    return verified.userId === account.userId && verified.email === account.email;
  } catch (error) {
    if (error instanceof AuthProviderError && [400, 401, 403, 422, 429].includes(error.status ?? 0))
      return false;
    throw error;
  }
}

export function audit(companyId: string | null, actor: string, action: string, target = '') {
  return database()
    .prepare(
      'INSERT INTO security_audit(id,company_id,actor,action,target,created) VALUES (?,?,?,?,?,?)',
    )
    .bind(crypto.randomUUID(), companyId, actor, action, target, Date.now());
}

export async function createSession(
  result: unknown,
  fence: AuthenticationFence,
  recovery = false,
  oldHash?: string,
  expectedUserId?: string,
) {
  const t = z
    .object({
      access_token: z.string().min(1).max(20000),
      expires_in: z.number().positive().max(604800),
    })
    .parse(result);
  const user = await verifyToken(t.access_token),
    token = randomToken(),
    digest = await hash(token);
  if (expectedUserId && (user.userId !== expectedUserId || !oldHash))
    throw new UserFacingError('Identity changed. Please sign in again.');
  // No long-lived refresh tokens are retained. Reauthentication is explicit.
  const seconds = Math.min(t.expires_in, 3600),
    now = Date.now(),
    db = database();
  const predecessor =
    '(? IS NULL OR EXISTS(SELECT 1 FROM auth_sessions s JOIN auth_users p ON p.id=s.user_id WHERE s.hash=? AND s.expires>? AND s.epoch=p.session_epoch AND p.recovery_id IS NULL))';
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO auth_users(id,email,verified_at) SELECT ?,?,?
      WHERE NOT EXISTS(SELECT 1 FROM auth_users WHERE id=? AND (session_epoch>? OR recovery_id IS NOT NULL)) AND ${predecessor}
      ON CONFLICT(id) DO UPDATE SET email=excluded.email,verified_at=excluded.verified_at`,
      )
      .bind(
        user.userId,
        user.email,
        now,
        user.userId,
        fence.epoch,
        oldHash || null,
        oldHash || null,
        now,
      ),
    db
      .prepare(
        `INSERT INTO auth_sessions(hash,user_id,token,expires,reauthenticated_at,recovery,epoch)
      SELECT ?,id,?,?,?,?,session_epoch FROM auth_users WHERE id=? AND session_epoch<=? AND recovery_id IS NULL AND ${predecessor}`,
      )
      .bind(
        digest,
        await seal(t.access_token, digest),
        now + seconds * 1000,
        recovery ? 0 : now,
        recovery ? 1 : 0,
        user.userId,
        fence.epoch,
        oldHash || null,
        oldHash || null,
        now,
      ),
    ...(oldHash
      ? [
          db
            .prepare(
              'DELETE FROM auth_sessions WHERE hash=? AND EXISTS(SELECT 1 FROM auth_sessions WHERE hash=?)',
            )
            .bind(oldHash, digest),
        ]
      : []),
    db
      .prepare(
        'INSERT INTO security_audit(id,company_id,actor,action,target,created) SELECT ?,NULL,?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_sessions WHERE hash=?)',
      )
      .bind(
        crypto.randomUUID(),
        user.userId,
        recovery ? 'recovery.started' : 'session.created',
        '',
        now,
        digest,
      ),
    db.prepare('SELECT hash FROM auth_sessions WHERE hash=?').bind(digest),
  ]);
  if (results.at(-1)?.results?.length !== 1)
    throw new UserFacingError(
      'Authentication changed. Please sign in again or request a fresh recovery link.',
    );
  return { token, seconds, user };
}

export async function sessionFromHeaders(
  headers: Headers,
): Promise<(AuthUser & { accessToken: string }) | null> {
  // No session cookie means anonymous: there is nothing to verify, so this is never an outage.
  if (!cookieValue(headers, '__Host-pantrack') && !cookieValue(headers, 'pantrack_local'))
    return null;
  try {
    const raw = cookieValue(
      headers,
      appOrigin().startsWith('https:') ? '__Host-pantrack' : 'pantrack_local',
    );
    if (!/^[a-f0-9]{64}$/.test(raw)) return null;
    // D1 owns local revocation; provider success cannot resurrect a revoked session.
    const digest = await hash(raw),
      db = database(),
      row = await db
        .prepare(
          'SELECT s.*,u.email AS verified_email FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND s.epoch=u.session_epoch AND u.recovery_id IS NULL',
        )
        .bind(digest, Date.now())
        .first<{
          user_id: string;
          token: string;
          expires: number;
          reauthenticated_at: number;
          recovery: number;
          epoch: number;
          verified_email: string;
        }>();
    if (!row) return null;
    let accessToken: string;
    try {
      accessToken = await unseal(row.token, digest);
    } catch (error) {
      if (
        error instanceof DOMException &&
        ['OperationError', 'InvalidCharacterError'].includes(error.name)
      )
        return null;
      throw error;
    }
    const user = await verifyToken(accessToken);
    if (user.userId !== row.user_id) return null;
    // Recovery may have happened while the provider GET was in flight.
    if (
      !(await db
        .prepare(
          'SELECT s.hash FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.epoch=? AND s.expires>? AND s.epoch=u.session_epoch AND u.recovery_id IS NULL',
        )
        .bind(digest, user.userId, row.epoch, Date.now())
        .first())
    )
      return null;
    if (row.verified_email !== user.email) {
      // Remember a newly observed verified address so background jobs fail closed on old consent.
      const changed = await db
        .prepare(
          `
        UPDATE auth_users SET email=?,verified_at=? WHERE id=? AND session_epoch=?
        AND recovery_id IS NULL AND EXISTS (
          SELECT 1 FROM auth_sessions WHERE hash=? AND user_id=? AND epoch=? AND expires>?
        ) RETURNING id
      `,
        )
        .bind(
          user.email,
          Date.now(),
          user.userId,
          row.epoch,
          digest,
          user.userId,
          row.epoch,
          Date.now(),
        )
        .first();
      if (!changed) return null;
    }
    return {
      ...user,
      sessionEpoch: row.epoch,
      // Every password session is Owner level until PINs arrive (café account step S2).
      level: 'owner',
      sessionHash: digest,
      reauthenticatedAt: row.reauthenticated_at,
      recovery: !!row.recovery,
      accessToken,
    };
  } catch (error) {
    if (error instanceof AuthProviderError && (error.status === 401 || error.status === 403))
      return null;
    throw new SessionUnavailableError();
  }
}

export { recentlyVerified } from '@/lib/reauthentication';
