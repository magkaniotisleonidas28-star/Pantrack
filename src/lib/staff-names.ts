// Café account step S4b (decision 0013): staff names. Managers and the owner keep a list of
// names; the owner can switch names off. When names are on, the café tablet asks "Who's
// this?" as each task starts (S4c), with Skip. Every waste entry, run-out report and delivery
// count (and, from S5, stock count) records the device, the level and any tapped name. A
// tapped name is a note, not proof: there is no PIN for Staff.
import { database } from '@/db/raw';

export const MAX_STAFF_NAMES = 50;
export const STAFF_NAME_MAX = 40;
/** Request header carrying the tapped name's id, or "skip". */
export const STAFF_NAME_HEADER = 'x-pantrack-staff-name';

export type EntryKind = 'waste' | 'run_out' | 'delivery_count' | 'count';
export type StaffName = { id: string; name: string };

export class StaffNameError extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

export async function staffNames(companyId: string) {
  const db = database();
  const [names, settings] = await Promise.all([
    db
      .prepare(
        'SELECT id,name FROM cafe_staff_names WHERE company_id=? AND removed_at IS NULL ORDER BY name_key,id',
      )
      .bind(companyId)
      .all<StaffName>(),
    db
      .prepare('SELECT names_enabled FROM cafe_staff_settings WHERE company_id=?')
      .bind(companyId)
      .first<{ names_enabled: number }>(),
  ]);
  // Names are on unless the owner switched them off.
  return { enabled: settings ? settings.names_enabled === 1 : true, names: names.results };
}

export async function addStaffName(input: {
  companyId: string;
  name: string;
  actor: string;
  now?: number;
}) {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name || name.length > STAFF_NAME_MAX)
    throw new StaffNameError(`Enter a name of up to ${STAFF_NAME_MAX} characters.`, 400);
  const id = crypto.randomUUID(),
    now = input.now ?? Date.now();
  let added;
  try {
    added = await database()
      .prepare(
        `INSERT INTO cafe_staff_names(company_id,id,name,name_key,created_at,created_by)
          SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM cafe_staff_names WHERE company_id=? AND removed_at IS NULL)<?`,
      )
      .bind(
        input.companyId,
        id,
        name,
        nameKey(name),
        now,
        input.actor,
        input.companyId,
        MAX_STAFF_NAMES,
      )
      .run();
  } catch {
    throw new StaffNameError(`${name} is already on the list.`);
  }
  if (!added.meta.changes)
    throw new StaffNameError(`The list holds up to ${MAX_STAFF_NAMES} names. Remove one first.`);
  return { id, name };
}

/** Takes a name off the list; entries keep the name they were made with. */
export async function removeStaffName(input: {
  companyId: string;
  id: string;
  actor: string;
  now?: number;
}) {
  const removed = await database()
    .prepare(
      'UPDATE cafe_staff_names SET removed_at=?,removed_by=? WHERE company_id=? AND id=? AND removed_at IS NULL',
    )
    .bind(input.now ?? Date.now(), input.actor, input.companyId, input.id)
    .run();
  if (!removed.meta.changes) throw new StaffNameError('That name is not on the list.', 404);
}

export async function setStaffNamesEnabled(input: {
  companyId: string;
  enabled: boolean;
  actor: string;
  now?: number;
}) {
  await database()
    .prepare(
      `INSERT INTO cafe_staff_settings(company_id,names_enabled,updated_at,updated_by) VALUES (?,?,?,?)
        ON CONFLICT(company_id) DO UPDATE SET names_enabled=excluded.names_enabled,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
    )
    .bind(input.companyId, input.enabled ? 1 : 0, input.now ?? Date.now(), input.actor)
    .run();
}

/** Which entries record a name: by the route's address and action. */
export function entryKind(pathname: string, action: unknown, movement?: unknown): EntryKind | null {
  if (pathname === '/api/waste' || pathname === '/api/waste/entries') return 'waste';
  if (
    pathname === '/api/inventory' &&
    (action === 'countExact' || (action === 'packageStockExact' && movement === 'count'))
  )
    return 'count';
  if (pathname === '/api/inventory/run-out' && action === 'report') return 'run_out';
  if (pathname === '/api/po-cart-deliveries' && action === 'count') return 'delivery_count';
  return null;
}

/**
 * Records who an entry says made it, once per entry. A name counts only while it is listed
 * and names are on; otherwise the entry keeps the device and level alone.
 */
export async function recordEntryName(input: {
  companyId: string;
  operationId: string;
  kind: EntryKind;
  tapped: string | null;
  deviceId?: string;
  level: 'staff' | 'manager' | 'owner';
  now?: number;
}) {
  const skipped = input.tapped === 'skip';
  const id = !skipped && input.tapped && /^[0-9a-f-]{36}$/.test(input.tapped) ? input.tapped : null;
  await database()
    .prepare(
      `INSERT OR IGNORE INTO cafe_entry_names(company_id,operation_id,kind,staff_name_id,staff_name,skipped,device_id,level,created_at)
        SELECT ?,?,?,n.id,n.name,?,?,?,? FROM (SELECT 1) LEFT JOIN cafe_staff_names n
          ON n.company_id=? AND n.id=? AND n.removed_at IS NULL
          AND COALESCE((SELECT names_enabled FROM cafe_staff_settings WHERE company_id=?),1)=1`,
    )
    .bind(
      input.companyId,
      input.operationId,
      input.kind,
      skipped ? 1 : 0,
      input.deviceId ?? null,
      input.level,
      input.now ?? Date.now(),
      input.companyId,
      id,
      input.companyId,
    )
    .run();
}

export type EntryNameView = {
  operationId: string;
  kind: EntryKind;
  name: string | null;
  skipped: boolean;
  device: string | null;
  level: string;
  at: number;
};

/** The latest entries with who made them, for managers and the owner. */
export async function recentEntryNames(companyId: string, limit = 50) {
  const rows = await database()
    .prepare(
      `SELECT e.operation_id,e.kind,e.staff_name,e.skipped,e.level,e.created_at,d.name AS device
        FROM cafe_entry_names e LEFT JOIN cafe_devices d ON d.id=e.device_id AND d.company_id=e.company_id
        WHERE e.company_id=? ORDER BY e.created_at DESC,e.operation_id LIMIT ?`,
    )
    .bind(companyId, limit)
    .all<{
      operation_id: string;
      kind: EntryKind;
      staff_name: string | null;
      skipped: number;
      level: string;
      created_at: number;
      device: string | null;
    }>();
  return rows.results.map((row): EntryNameView => ({
    operationId: row.operation_id,
    kind: row.kind,
    name: row.staff_name,
    skipped: row.skipped === 1,
    device: row.device,
    level: row.level,
    at: row.created_at,
  }));
}
