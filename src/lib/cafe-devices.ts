// Café account step S2a (decision 0013): devices. A café tablet or someone's own phone or
// laptop is signed in to one café with its own random token, kept only as a hash. It never
// holds the password or the sign-in provider's token, so it can stay signed in. It is Staff
// level unless a PIN raised it (S2b, cafe-pins.ts). It ends when the owner disconnects it, after
// DEVICE_UNUSED_LIMIT_MS without use, or when the account's password changes.
import { database } from '@/db/raw';
import { appOrigin, cookieValue, hash, randomToken, type AuthUser } from '@/lib/auth';
import { SessionUnavailableError } from '@/lib/auth-availability';
import { deviceLevel, IDLE_LOCK_MS } from '@/lib/cafe-pins';

export type DeviceKind = 'tablet' | 'personal';
export const DEVICE_KINDS: readonly DeviceKind[] = ['tablet', 'personal'];
/** A device unused for this long is refused and has to be set up again. */
export const DEVICE_UNUSED_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;
/** How often a device's "last used" time is written, at most. */
export const DEVICE_SEEN_INTERVAL_MS = 5 * 60 * 1000;
/** Signed-in devices one café may have at once. */
export const MAX_CAFE_DEVICES = 20;
/** Browsers keep a cookie at most about 400 days; the server's own limits end it sooner. */
const COOKIE_SECONDS = 400 * 24 * 60 * 60;

/** A device (table alias d) still signed in, given the unused cut-off bound in its place. */
const LIVE = `d.disconnected_at IS NULL AND d.last_seen_at>?
  AND d.epoch=(SELECT session_epoch FROM auth_users WHERE id=d.user_id)`;

export type DeviceView = {
  id: string;
  kind: DeviceKind;
  name: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
};

export class DeviceError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}

export function deviceCookieName(origin = appOrigin()) {
  return origin.startsWith('https:') ? '__Host-pantrack-device' : 'pantrack_device_local';
}

export function deviceCookie(token: string, origin = appOrigin()) {
  const secure = origin.startsWith('https:');
  return `${deviceCookieName(origin)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? COOKIE_SECONDS : 0}${secure ? '; Secure' : ''}`;
}

type DeviceRow = {
  id: string;
  company_id: string;
  user_id: string;
  kind: DeviceKind;
  name: string;
  last_seen_at: number;
  level: string;
  level_active_at: number;
  email: string;
  epoch: number;
};

/**
 * The device signed in on this browser, or null. A device is refused once disconnected,
 * unused too long, after a password change, or when its account left the café.
 */
export async function deviceSessionFromHeaders(
  headers: Headers,
  now = Date.now(),
): Promise<AuthUser | null> {
  // No device cookie means no device: nothing to check, so never an outage. This runs
  // before reading the site's configured address, as the password sign-in does.
  if (
    !cookieValue(headers, deviceCookieName('https:')) &&
    !cookieValue(headers, deviceCookieName('http:'))
  )
    return null;
  const raw = cookieValue(headers, deviceCookieName());
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  try {
    const db = database(),
      row = await db
        .prepare(
          `SELECT d.id,d.company_id,d.user_id,d.kind,d.name,d.last_seen_at,d.level,d.level_active_at,d.epoch,u.email
            FROM cafe_devices d JOIN auth_users u ON u.id=d.user_id
            WHERE d.token_hash=? AND d.disconnected_at IS NULL AND d.last_seen_at>?
              AND d.epoch=u.session_epoch AND u.recovery_id IS NULL
              AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=d.user_id AND m.company_id=d.company_id)`,
        )
        .bind(await hash(raw), now - DEVICE_UNUSED_LIMIT_MS)
        .first<DeviceRow>();
    if (!row) return null;
    if (now - row.last_seen_at >= DEVICE_SEEN_INTERVAL_MS)
      await db
        .prepare('UPDATE cafe_devices SET last_seen_at=? WHERE id=? AND last_seen_at<?')
        .bind(now, row.id, now)
        .run();
    return {
      userId: row.user_id,
      email: row.email,
      sessionEpoch: row.epoch,
      displayName: row.name,
      fullName: null,
      // Staff, or the level a PIN opened until the idle lock (cafe-pins.ts).
      level: deviceLevel(row, now),
      ...(deviceLevel(row, now) !== 'staff'
        ? { deviceLockAt: row.level_active_at + IDLE_LOCK_MS[row.kind] }
        : {}),
      deviceId: row.id,
      deviceCompanyId: row.company_id,
      deviceKind: row.kind,
    };
  } catch {
    throw new SessionUnavailableError();
  }
}

/**
 * Turns a fresh password sign-in into a device for one café. The password session is
 * ended in the same write, so the browser keeps only the device's token.
 */
export async function registerDevice(input: {
  session: AuthUser;
  companyId: string;
  kind: DeviceKind;
  name: string;
  now?: number;
}) {
  const now = input.now ?? Date.now(),
    db = database(),
    id = crypto.randomUUID(),
    token = randomToken(),
    tokenHash = await hash(token);
  if (!input.session.sessionHash)
    throw new DeviceError('Sign in with the café email and password to set up this device.', 403);
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO cafe_devices(id,company_id,user_id,kind,name,token_hash,epoch,created_at,last_seen_at)
          SELECT ?,?,u.id,?,?,?,u.session_epoch,?,? FROM auth_users u
          WHERE u.id=? AND u.recovery_id IS NULL
            AND EXISTS(SELECT 1 FROM memberships m WHERE m.user_id=u.id AND m.company_id=? AND m.role='owner')
            AND EXISTS(SELECT 1 FROM auth_sessions s WHERE s.hash=? AND s.user_id=u.id AND s.epoch=u.session_epoch AND s.expires>?)
            AND (SELECT count(*) FROM cafe_devices d WHERE d.company_id=? AND ${LIVE})<?`,
      )
      .bind(
        id,
        input.companyId,
        input.kind,
        input.name,
        tokenHash,
        now,
        now,
        input.session.userId,
        input.companyId,
        input.session.sessionHash,
        now,
        input.companyId,
        now - DEVICE_UNUSED_LIMIT_MS,
        MAX_CAFE_DEVICES,
      ),
    db
      .prepare(
        'DELETE FROM auth_sessions WHERE hash=? AND EXISTS(SELECT 1 FROM cafe_devices WHERE id=?)',
      )
      .bind(input.session.sessionHash, id),
    db
      .prepare(
        'INSERT INTO security_audit(id,company_id,actor,action,target,created) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cafe_devices WHERE id=?)',
      )
      .bind(
        crypto.randomUUID(),
        input.companyId,
        input.session.userId,
        'device.registered',
        id,
        now,
        id,
      ),
    db.prepare('SELECT id FROM cafe_devices WHERE id=?').bind(id),
  ]);
  if (results.at(-1)?.results?.length !== 1) {
    const active = await db
      .prepare(`SELECT count(*) AS n FROM cafe_devices d WHERE d.company_id=? AND ${LIVE}`)
      .bind(input.companyId, now - DEVICE_UNUSED_LIMIT_MS)
      .first<{ n: number }>();
    if ((active?.n ?? 0) >= MAX_CAFE_DEVICES)
      throw new DeviceError(
        `This café already has ${MAX_CAFE_DEVICES} devices. Disconnect one first.`,
      );
    throw new DeviceError('Your sign-in changed. Sign in again to set up this device.', 403);
  }
  return { id, token };
}

export async function listDevices(companyId: string, currentId?: string, now = Date.now()) {
  const rows = await database()
    .prepare(
      `SELECT d.id,d.kind,d.name,d.created_at,d.last_seen_at FROM cafe_devices d
        WHERE d.company_id=? AND ${LIVE} ORDER BY d.created_at,d.id`,
    )
    .bind(companyId, now - DEVICE_UNUSED_LIMIT_MS)
    .all<{
      id: string;
      kind: DeviceKind;
      name: string;
      created_at: number;
      last_seen_at: number;
    }>();
  return rows.results.map((row): DeviceView => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    current: row.id === currentId,
  }));
}

/** Ends one device of the café. Returns false when it was not signed in. */
export async function disconnectDevice(input: {
  companyId: string;
  id: string;
  actor: string;
  now?: number;
}) {
  const now = input.now ?? Date.now(),
    db = database();
  const [result] = await db.batch([
    db
      .prepare(
        'UPDATE cafe_devices SET disconnected_at=?,disconnected_by=? WHERE id=? AND company_id=? AND disconnected_at IS NULL',
      )
      .bind(now, input.actor, input.id, input.companyId),
    db
      .prepare(
        'INSERT INTO security_audit(id,company_id,actor,action,target,created) SELECT ?,?,?,?,?,? WHERE changes()=1',
      )
      .bind(
        crypto.randomUUID(),
        input.companyId,
        input.actor,
        'device.disconnected',
        input.id,
        now,
      ),
  ]);
  return result.meta.changes === 1;
}
