// Café account step S2b (decision 0013): the shared Manager PIN and the Owner PIN.
// - Only a keyed, salted hash is stored. The key is derived from the server's
//   AUTH_ENCRYPTION_KEY, so the database alone can't be used to guess PINs.
// - A PIN raises one café device to Manager or Owner. It falls back to Staff after the
//   idle lock: 5 minutes on a tablet, 15 on someone's own device.
// - Wrong tries are limited per device (5 in a row, then a pause that grows) and across
//   the café (20 an hour). Every try is recorded before it is checked, so tries sent at
//   once can't get past the limits.
import { env } from 'cloudflare:workers';
import { database } from '@/db/raw';
import type { DeviceKind } from '@/lib/cafe-devices';
import type { Level } from '@/lib/session-level';

export type PinLevel = 'manager' | 'owner';
export const PIN_LENGTH: Record<PinLevel, { min: number; max: number }> = {
  manager: { min: 4, max: 8 },
  owner: { min: 6, max: 8 },
};
export const IDLE_LOCK_MS: Record<DeviceKind, number> = {
  tablet: 5 * 60_000,
  personal: 15 * 60_000,
};
export const WRONG_IN_A_ROW = 5;
/** Pauses after each run of wrong tries on a device: 1, 5, 15, then 60 minutes. */
export const PAUSE_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
export const CAFE_WRONG_LIMIT = 20;
export const CAFE_WINDOW_MS = 60 * 60_000;
const KEY_VERSION = 1;

export class PinError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// Easy to guess: one digit repeated, a straight run up or down, a repeated pair or
// triple, or one of the most common PINs.
const COMMON = new Set([
  '1004',
  '2000',
  '6969',
  '1122',
  '1313',
  '2001',
  '1010',
  '4321',
  '1212',
  '7777',
  '2580',
  '112233',
  '121212',
  '123123',
  '123321',
  '159753',
  '147258',
  '696969',
  '654321',
  '520520',
  '102030',
  '111222',
]);
export function pinProblem(pin: string, level: PinLevel): string | null {
  const { min, max } = PIN_LENGTH[level];
  const name = level === 'owner' ? 'The Owner PIN' : 'The Manager PIN';
  if (!new RegExp(`^\\d{${min},${max}}$`).test(pin))
    return `${name} must be ${min} to ${max} digits.`;
  const digits = [...pin].map(Number);
  const steps = new Set(digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10));
  const repeats = (size: number) =>
    pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size);
  if (
    COMMON.has(pin) ||
    (steps.size === 1 && [0, 1, 9].includes([...steps][0])) ||
    repeats(2) ||
    repeats(3)
  )
    return `${name} is too easy to guess. Choose another.`;
  return null;
}

let keyPromise: Promise<CryptoKey> | null = null;
let keySecret = '';
async function pinKey() {
  const secret = (env as unknown as Record<string, string | undefined>).AUTH_ENCRYPTION_KEY || '';
  if (!/^[a-fA-F0-9]{64}$/.test(secret)) throw new PinError('PINs are not configured.', 503);
  if (!keyPromise || keySecret !== secret) {
    keySecret = secret;
    keyPromise = (async () => {
      const base = await crypto.subtle.importKey(
        'raw',
        Uint8Array.from(secret.match(/../g)!, (x) => parseInt(x, 16)),
        'HKDF',
        false,
        ['deriveKey'],
      );
      return crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: new TextEncoder().encode('pantrack-cafe-pin'),
          info: new TextEncoder().encode('v' + KEY_VERSION),
        },
        base,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
      );
    })();
  }
  return keyPromise;
}

const message = (salt: string, companyId: string, level: PinLevel, pin: string) =>
  new TextEncoder().encode([salt, companyId, level, pin].join('\n'));
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');

export async function hashPin(companyId: string, level: PinLevel, pin: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = hex(
    await crypto.subtle.sign('HMAC', await pinKey(), message(salt, companyId, level, pin)),
  );
  return { hash, salt, keyVersion: KEY_VERSION };
}

type PinRow = { level: PinLevel; hash: string; salt: string };
async function matching(companyId: string, pin: string, rows: PinRow[]) {
  const key = await pinKey();
  let found: PinLevel | null = null;
  // Check every stored PIN, so the time taken doesn't say which one was close.
  for (const row of rows) {
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      Uint8Array.from(row.hash.match(/../g)!, (x) => parseInt(x, 16)),
      message(row.salt, companyId, row.level, pin),
    );
    if (ok && (found === null || row.level === 'owner')) found = row.level;
  }
  return found;
}

async function pinRows(companyId: string) {
  return (
    await database()
      .prepare('SELECT level,hash,salt FROM cafe_pins WHERE company_id=?')
      .bind(companyId)
      .all<PinRow>()
  ).results;
}

export async function pinsStatus(companyId: string) {
  const rows = await pinRows(companyId);
  return {
    manager: rows.some((row) => row.level === 'manager'),
    owner: rows.some((row) => row.level === 'owner'),
  };
}

/** First-time setup: both PINs at once, only while the café has none. */
export async function setFirstPins(input: {
  companyId: string;
  actor: string;
  managerPin: string;
  ownerPin: string;
  now?: number;
}) {
  const problem = pinProblem(input.managerPin, 'manager') ?? pinProblem(input.ownerPin, 'owner');
  if (problem) throw new PinError(problem);
  if (input.managerPin === input.ownerPin)
    throw new PinError('The Manager and Owner PINs must be different.');
  const now = input.now ?? Date.now(),
    db = database(),
    [manager, owner] = await Promise.all([
      hashPin(input.companyId, 'manager', input.managerPin),
      hashPin(input.companyId, 'owner', input.ownerPin),
    ]);
  const insert = (level: PinLevel, h: typeof manager) =>
    db
      .prepare(
        `INSERT INTO cafe_pins(company_id,level,hash,salt,key_version,updated_at,updated_by)
          SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM cafe_pins WHERE company_id=? AND level='owner')`,
      )
      .bind(
        input.companyId,
        level,
        h.hash,
        h.salt,
        h.keyVersion,
        now,
        input.actor,
        input.companyId,
      );
  let saved = false;
  try {
    // The Manager PIN goes in first: the Owner PIN's absence is the guard for both.
    const results = await db.batch([
      insert('manager', manager),
      insert('owner', owner),
      db
        .prepare(
          'INSERT INTO security_audit(id,company_id,actor,action,target,created) SELECT ?,?,?,?,?,? WHERE changes()=1',
        )
        .bind(crypto.randomUUID(), input.companyId, input.actor, 'pin.set', 'manager,owner', now),
    ]);
    saved = results[0].meta.changes === 1 && results[1].meta.changes === 1;
  } catch {
    saved = false;
  }
  if (!saved) throw new PinError('This café already has PINs.', 409);
}

/** Replaces one PIN. The caller has checked the session may (Owner level). */
export async function changePin(input: {
  companyId: string;
  actor: string;
  level: PinLevel;
  pin: string;
  now?: number;
}) {
  const problem = pinProblem(input.pin, input.level);
  if (problem) throw new PinError(problem);
  const other = input.level === 'owner' ? 'manager' : 'owner';
  const otherRow = (await pinRows(input.companyId)).filter((row) => row.level === other);
  if (!otherRow.length) throw new PinError('Set up the café PINs first.', 409);
  if ((await matching(input.companyId, input.pin, otherRow)) !== null)
    throw new PinError('The Manager and Owner PINs must be different.');
  const now = input.now ?? Date.now(),
    db = database(),
    h = await hashPin(input.companyId, input.level, input.pin);
  const [result] = await db.batch([
    db
      .prepare(
        'UPDATE cafe_pins SET hash=?,salt=?,key_version=?,updated_at=?,updated_by=? WHERE company_id=? AND level=?',
      )
      .bind(h.hash, h.salt, h.keyVersion, now, input.actor, input.companyId, input.level),
    auditStatement(input.companyId, input.actor, 'pin.changed', input.level, now),
    // Devices raised with the old PIN go back to Staff.
    db
      .prepare("UPDATE cafe_devices SET level='staff' WHERE company_id=? AND level=?")
      .bind(input.companyId, input.level),
  ]);
  if (result.meta.changes !== 1) throw new PinError('Set up the café PINs first.', 409);
}

function auditStatement(
  companyId: string,
  actor: string,
  action: string,
  target: string,
  now: number,
) {
  return database()
    .prepare(
      'INSERT INTO security_audit(id,company_id,actor,action,target,created) VALUES (?,?,?,?,?,?)',
    )
    .bind(crypto.randomUUID(), companyId, actor, action, target, now);
}

export type TryResult =
  | { status: 'right'; level: PinLevel }
  | { status: 'wrong'; triesLeft: number }
  | { status: 'paused'; until: number; cafe: boolean }
  | { status: 'no_pins' };

// Wrong (or still unchecked) tries on this device since its run last restarted.
const STREAK = `(SELECT count(*) FROM cafe_pin_attempts a WHERE a.device_id=d.id
  AND a.seq>d.pin_streak_after AND a.outcome!='right')`;
// Wrong (or still unchecked) tries across the café in the last hour; binds company, since.
const CAFE_WRONG = `(SELECT count(*) FROM cafe_pin_attempts WHERE company_id=? AND at>? AND outcome!='right')`;

/**
 * Checks a PIN typed on a device, within the limits. `only` limits which PIN counts,
 * such as the Owner PIN when changing it.
 */
export async function tryPin(input: {
  companyId: string;
  deviceId: string;
  actor: string;
  pin: string;
  only?: PinLevel;
  now?: number;
}): Promise<TryResult> {
  const now = input.now ?? Date.now(),
    db = database(),
    since = now - CAFE_WINDOW_MS;
  const rows = (await pinRows(input.companyId)).filter(
    (row) => !input.only || row.level === input.only,
  );
  if (!rows.length) return { status: 'no_pins' };
  // 1. Record the try first; the database refuses it when a limit is reached.
  const reserved = await db
    .prepare(
      `INSERT INTO cafe_pin_attempts(company_id,device_id,at,outcome)
        SELECT ?,d.id,?,'pending' FROM cafe_devices d
        WHERE d.id=? AND d.company_id=? AND d.disconnected_at IS NULL AND d.pin_paused_until<=?
          AND ${STREAK}<? AND ${CAFE_WRONG}<?
        RETURNING seq`,
    )
    .bind(
      input.companyId,
      now,
      input.deviceId,
      input.companyId,
      now,
      WRONG_IN_A_ROW,
      input.companyId,
      since,
      CAFE_WRONG_LIMIT,
    )
    .first<{ seq: number }>();
  if (!reserved) return paused(input.companyId, input.deviceId, now);
  // 2. Check it, and record the outcome.
  const level = /^\d{4,8}$/.test(input.pin)
    ? await matching(input.companyId, input.pin, rows)
    : null;
  if (level) {
    await db.batch([
      db.prepare("UPDATE cafe_pin_attempts SET outcome='right' WHERE seq=?").bind(reserved.seq),
      db
        .prepare(
          'UPDATE cafe_devices SET pin_pauses=0,pin_streak_after=max(pin_streak_after,?) WHERE id=?',
        )
        .bind(reserved.seq, input.deviceId),
    ]);
    return { status: 'right', level };
  }
  const results = await db.batch([
    db.prepare("UPDATE cafe_pin_attempts SET outcome='wrong' WHERE seq=?").bind(reserved.seq),
    // A fifth wrong try in a row pauses the device, longer each time, and starts a new run.
    db
      .prepare(
        `UPDATE cafe_devices AS d SET
          pin_paused_until=?+json_extract(?,'$['||min(d.pin_pauses,?)||']'),
          pin_pauses=d.pin_pauses+1,
          pin_streak_after=(SELECT max(seq) FROM cafe_pin_attempts WHERE device_id=d.id)
        WHERE d.id=? AND ${STREAK}>=?`,
      )
      .bind(now, JSON.stringify(PAUSE_MS), PAUSE_MS.length - 1, input.deviceId, WRONG_IN_A_ROW),
    db
      .prepare(
        `INSERT INTO security_audit(id,company_id,actor,action,target,created)
          SELECT ?,?,?,'pin.device_paused',?,? WHERE changes()=1`,
      )
      .bind(crypto.randomUUID(), input.companyId, input.actor, input.deviceId, now),
    // The café-wide limit: tell the owner once each time it is reached.
    db
      .prepare(
        `INSERT INTO security_audit(id,company_id,actor,action,target,created)
          SELECT ?,?,?,'pin.cafe_paused','',? WHERE ${CAFE_WRONG}>=?
            AND NOT EXISTS(SELECT 1 FROM security_audit WHERE company_id=? AND action='pin.cafe_paused' AND created>?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.companyId,
        input.actor,
        now,
        input.companyId,
        since,
        CAFE_WRONG_LIMIT,
        input.companyId,
        since,
      ),
  ]);
  if (results[1].meta.changes) return paused(input.companyId, input.deviceId, now);
  const left = await db
    .prepare(`SELECT ${STREAK} AS n FROM cafe_devices d WHERE d.id=?`)
    .bind(input.deviceId)
    .first<{ n: number }>();
  return { status: 'wrong', triesLeft: Math.max(0, WRONG_IN_A_ROW - (left?.n ?? 0)) };
}

async function paused(companyId: string, deviceId: string, now: number): Promise<TryResult> {
  const db = database(),
    since = now - CAFE_WINDOW_MS;
  const device = await db
    .prepare('SELECT pin_paused_until FROM cafe_devices WHERE id=? AND company_id=?')
    .bind(deviceId, companyId)
    .first<{ pin_paused_until: number }>();
  if (!device) throw new PinError('This device is not signed in.', 403);
  if (device.pin_paused_until > now)
    return { status: 'paused', until: device.pin_paused_until, cafe: false };
  // The café limit lifts as its oldest counted try passes the hour.
  const oldest = await db
    .prepare(
      `SELECT at FROM cafe_pin_attempts WHERE company_id=? AND at>? AND outcome!='right'
        ORDER BY at DESC LIMIT 1 OFFSET ?`,
    )
    .bind(companyId, since, CAFE_WRONG_LIMIT - 1)
    .first<{ at: number }>();
  if (oldest) return { status: 'paused', until: oldest.at + CAFE_WINDOW_MS, cafe: true };
  // Other tries on this device are still being checked; wait a moment.
  return { status: 'paused', until: now + 1000, cafe: false };
}

/** Raises a device to the level its PIN opened, starting its idle clock. */
export async function raiseDevice(
  deviceId: string,
  companyId: string,
  level: PinLevel,
  actor: string,
  now = Date.now(),
) {
  const db = database();
  await db.batch([
    db
      .prepare(
        'UPDATE cafe_devices SET level=?,level_active_at=? WHERE id=? AND company_id=? AND disconnected_at IS NULL',
      )
      .bind(level, now, deviceId, companyId),
    auditStatement(companyId, actor, 'device.unlocked', `${deviceId}:${level}`, now),
  ]);
}

/** Back to Staff now (the Lock button). */
export async function lockDevice(deviceId: string, now = Date.now()) {
  await database()
    .prepare("UPDATE cafe_devices SET level='staff',level_active_at=? WHERE id=?")
    .bind(now, deviceId)
    .run();
}

/** Someone used the device: restart the idle clock if it is still unlocked. */
export async function deviceActive(deviceId: string, kind: DeviceKind, now = Date.now()) {
  await database()
    .prepare(
      "UPDATE cafe_devices SET level_active_at=? WHERE id=? AND level!='staff' AND level_active_at>?",
    )
    .bind(now, deviceId, now - IDLE_LOCK_MS[kind])
    .run();
}

/** The level a device acts at now: its PIN level until the idle lock, then Staff. */
export function deviceLevel(
  row: { level: string; level_active_at: number; kind: DeviceKind },
  now = Date.now(),
): Level {
  if (row.level !== 'manager' && row.level !== 'owner') return 'staff';
  return now - row.level_active_at < IDLE_LOCK_MS[row.kind] ? row.level : 'staff';
}
