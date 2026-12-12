import { D1CloverOptionLinks } from './d1-clover-option-links';
import type { InventoryConsumptionResult, UnitDimension } from './inventory-consumption-contract';
import type { SalesEventV1, SalesStatusSummary } from './sales-event-model';

/** Taken off stock · linked but not taken yet · Not tracked · waiting for a link. */
export type SaleLineStatus = 'taken' | 'linked' | 'not_tracked' | 'waiting';

export type SaleDetail = {
  items: {
    name: string;
    quantity: string;
    status: SaleLineStatus;
    options: { name: string; status: SaleLineStatus }[];
  }[];
  /** What this sale took off stock, per product. */
  used: { productId: string; name: string; dimension: UnitDimension; minor: string }[];
  /** A Clover order Pantrack couldn't read: no lines to show. */
  unreadable: boolean;
};

export type SalesHistoryPage = {
  sales: (SalesStatusSummary & { detail: SaleDetail })[];
  nextBefore: string | null;
  today: { sales: number; taken: number; notTracked: number; paused: number } | null;
};

type EventRow = {
  event_key: string;
  state: SalesStatusSummary['state'];
  provider: string;
  external_order_id: string;
  occurred_at: string;
  received_at: string;
  time_quality: SalesStatusSummary['timeQuality'];
  revision: number;
  last_reason: string | null;
  lease_expires_at: string | null;
  application_key: string;
  normalized_json: string;
};

const EVENT_COLUMNS = `e.event_key,s.state,e.provider,e.external_order_id,
  COALESCE(c.occurred_at,e.occurred_at) AS occurred_at,e.received_at,
  CASE WHEN c.event_key IS NULL THEN json_extract(e.normalized_json,'$.timeQuality') ELSE 'confirmed' END AS time_quality,
  e.revision,s.last_reason,s.lease_expires_at,e.application_key,e.normalized_json
  FROM sales_events e JOIN sales_event_states s ON s.company_id=e.company_id AND s.event_key=e.event_key
  LEFT JOIN sales_event_occurrence_confirmations c ON c.company_id=e.company_id AND c.event_key=e.event_key`;

const ids = (values: Iterable<string>) => JSON.stringify([...new Set(values)]);

/** One page of sales, newest received first; replaced copies are left out. */
export async function salesHistoryPage(
  db: D1Database,
  companyId: string,
  options: { limit: number; before?: string; since?: string },
): Promise<SalesHistoryPage> {
  const { limit, before, since } = options;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError('List limit must be between 1 and 100.');
  const cut = before ? before.indexOf('|') : -1;
  const cursor = cut > 0 ? [before!.slice(0, cut), before!.slice(cut + 1)] : null;
  const rows = await db
    .prepare(
      `SELECT ${EVENT_COLUMNS}
      WHERE e.company_id=? AND s.state<>'superseded'${
        cursor ? ' AND (e.received_at<? OR (e.received_at=? AND e.event_key>?))' : ''
      }
      ORDER BY e.received_at DESC,e.event_key LIMIT ?`,
    )
    .bind(companyId, ...(cursor ? [cursor[0], cursor[0], cursor[1]] : []), limit + 1)
    .all<EventRow>();
  const page = rows.results.slice(0, limit);
  const details = await buildDetails(db, companyId, page);
  const last = page[page.length - 1];
  return {
    sales: page.map((row) => ({ ...summary(row), detail: details[row.event_key] })),
    nextBefore:
      rows.results.length > limit && last ? `${last.received_at}|${last.event_key}` : null,
    today: since ? await todayCounts(db, companyId, since) : null,
  };
}

/** Details for listed sales (the Sales page's Recent sales). */
export async function saleDetails(
  db: D1Database,
  companyId: string,
  eventKeys: string[],
): Promise<Record<string, SaleDetail>> {
  if (!eventKeys.length) return {};
  const rows = await db
    .prepare(
      `SELECT ${EVENT_COLUMNS} WHERE e.company_id=? AND e.event_key IN (SELECT value FROM json_each(?))`,
    )
    .bind(companyId, ids(eventKeys))
    .all<EventRow>();
  return buildDetails(db, companyId, rows.results);
}

/**
 * Each order once: taken if any copy took stock; Not tracked only if a copy was
 * applied with nothing to take; otherwise paused if held or failed.
 */
async function todayCounts(db: D1Database, companyId: string, since: string) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS sales,COALESCE(SUM(t),0) AS taken,COALESCE(SUM(n AND NOT t),0) AS not_tracked,
        COALESCE(SUM(p AND NOT t AND NOT n),0) AS paused FROM (
        SELECT MAX(s.state='applied' AND COALESCE(s.last_reason,'')<>'not_tracked_noop') AS t,
          MAX(s.state='applied' AND s.last_reason='not_tracked_noop') AS n,
          MAX(s.state IN ('held','failed')) AS p
        FROM sales_events e JOIN sales_event_states s ON s.company_id=e.company_id AND s.event_key=e.event_key
        LEFT JOIN sales_event_occurrence_confirmations c ON c.company_id=e.company_id AND c.event_key=e.event_key
        WHERE e.company_id=? AND s.state<>'superseded' AND COALESCE(c.occurred_at,e.occurred_at)>=?
        GROUP BY e.provider,e.external_order_id)`,
    )
    .bind(companyId, since)
    .first<{ sales: number; taken: number; not_tracked: number; paused: number }>();
  return {
    sales: Number(row?.sales ?? 0),
    taken: Number(row?.taken ?? 0),
    notTracked: Number(row?.not_tracked ?? 0),
    paused: Number(row?.paused ?? 0),
  };
}

function summary(row: EventRow): SalesStatusSummary {
  const event = parse(row);
  return {
    eventKey: row.event_key,
    state: row.state,
    sourceKind: event?.source.kind ?? 'native',
    provider: row.provider,
    externalReference: row.external_order_id,
    eventType: event?.eventType ?? 'sale',
    occurredAt: row.occurred_at,
    receivedAt: row.received_at,
    timeQuality: row.time_quality,
    revision: row.revision,
    lastReason: row.last_reason,
    leaseExpiresAt: row.lease_expires_at,
  };
}

function parse(row: EventRow): SalesEventV1 | null {
  try {
    return JSON.parse(row.normalized_json) as SalesEventV1;
  } catch {
    return null;
  }
}

const isClover = (event: SalesEventV1) =>
  event.source.kind === 'native' && event.source.provider === 'clover';
const isLocalRecipe = (event: SalesEventV1) =>
  event.source.provider === 'pantrack-manual' || event.source.provider === 'pantrack-recipe-csv';

/**
 * Builds every sale's lines with a fixed number of lookups, plus one option-link
 * lookup per distinct linked option on sales not yet taken off stock. Status rules
 * follow sales processing (D1SalesMappingPort).
 */
async function buildDetails(db: D1Database, companyId: string, rows: EventRow[]) {
  const events = rows.map((row) => ({ row, event: parse(row) }));
  const applied = rows.filter((row) => row.state === 'applied').map((row) => row.application_key);
  const itemIds = new Set<string>(),
    optionIds = new Set<string>();
  for (const { event } of events)
    for (const line of event?.lines ?? []) {
      itemIds.add(line.externalItemId);
      for (const modifier of line.modifiers) optionIds.add(modifier.externalModifierId);
    }
  const all = <T>(sql: string, ...values: unknown[]) =>
    db
      .prepare(sql)
      .bind(companyId, ...values)
      .all<T>()
      .then((result) => result.results);
  const [results, itemLinks, marks, optionLinks, linkedOptions, registerLinks] = await Promise.all([
    applied.length
      ? all<{ idempotency_key: string; result_json: string }>(
          'SELECT idempotency_key,result_json FROM inventory_consumption_applications WHERE company_id=? AND idempotency_key IN (SELECT value FROM json_each(?))',
          ids(applied),
        )
      : [],
    all<{ environment: string; merchant_id: string; item_id: string; recipe_id: string }>(
      'SELECT environment,merchant_id,item_id,recipe_id FROM clover_item_mappings WHERE company_id=? AND item_id IN (SELECT value FROM json_each(?))',
      ids(itemIds),
    ),
    all<{
      environment: string;
      merchant_id: string;
      kind: string;
      external_id: string;
      name: string | null;
    }>(
      'SELECT environment,merchant_id,kind,external_id,name FROM clover_not_tracked WHERE company_id=? AND external_id IN (SELECT value FROM json_each(?))',
      ids([...itemIds, ...optionIds]),
    ),
    all<{
      environment: string;
      merchant_id: string;
      item_id: string;
      modifier_id: string;
      inventory_modifier_id: string;
    }>(
      'SELECT environment,merchant_id,item_id,modifier_id,inventory_modifier_id FROM clover_modifier_mappings WHERE company_id=? AND modifier_id IN (SELECT value FROM json_each(?))',
      ids(optionIds),
    ),
    all<{ environment: string; merchant_id: string; modifier_id: string }>(
      'SELECT DISTINCT environment,merchant_id,modifier_id FROM clover_option_links WHERE company_id=? AND modifier_id IN (SELECT value FROM json_each(?))',
      ids(optionIds),
    ),
    all<{ external_key: string; data: string }>(
      'SELECT external_key,data FROM register_mappings WHERE company_id=? AND external_key IN (SELECT value FROM json_each(?))',
      ids(itemIds),
    ),
  ]);
  const scoped = (environment: string, merchantId: string, ...rest: string[]) =>
    [environment, merchantId, ...rest].join('\u0000');
  const itemRecipe = new Map(
    itemLinks.map((r) => [scoped(r.environment, r.merchant_id, r.item_id), r.recipe_id]),
  );
  const markName = new Map(
    marks.map((r) => [scoped(r.environment, r.merchant_id, r.kind, r.external_id), r.name ?? '']),
  );
  const modifierLink = new Map(
    optionLinks.map((r) => [
      scoped(r.environment, r.merchant_id, r.item_id, r.modifier_id),
      r.inventory_modifier_id,
    ]),
  );
  const hasOptionLink = new Set(
    linkedOptions.map((r) => scoped(r.environment, r.merchant_id, r.modifier_id)),
  );
  const registerRecipe = new Map<string, string>();
  for (const r of registerLinks)
    try {
      const recipeId = (JSON.parse(r.data) as { recipeId?: unknown }).recipeId;
      if (typeof recipeId === 'string' && recipeId) registerRecipe.set(r.external_key, recipeId);
    } catch {
      // An unreadable link is no link, as in sales processing.
    }
  const consumption = new Map<string, InventoryConsumptionResult>();
  for (const r of results)
    try {
      consumption.set(r.idempotency_key, JSON.parse(r.result_json) as InventoryConsumptionResult);
    } catch {
      // Shown without amounts.
    }

  // Option-set links need the same choice-resolution as sales processing.
  const choiceLinks = new D1CloverOptionLinks(db);
  const resolved = new Map<string, Promise<string | null>>();
  const viaOptionLink = (event: SalesEventV1, recipeId: string, modifierId: string) => {
    const key = scoped(event.source.environment, event.source.merchantId, recipeId, modifierId);
    if (!resolved.has(key))
      resolved.set(
        key,
        choiceLinks.resolve(
          { companyId, environment: event.source.environment, merchantId: event.source.merchantId },
          recipeId,
          modifierId,
        ),
      );
    return resolved.get(key)!;
  };

  type Option = { name: string; status: SaleLineStatus; recipeId?: string; modifierId?: string };
  type Item = {
    name: string;
    quantity: string;
    status: SaleLineStatus;
    recipeId?: string;
    versionId?: string;
    options: Option[];
  };
  const drafts = new Map<
    string,
    {
      items: Item[];
      used: { productId: string; dimension: UnitDimension; minor: bigint }[];
      unreadable: boolean;
    }
  >();
  for (const { row, event } of events) {
    const items: Item[] = [];
    const used = new Map<string, { productId: string; dimension: UnitDimension; minor: bigint }>();
    const result = row.state === 'applied' ? consumption.get(row.application_key) : undefined;
    const taken =
      result?.status === 'applied'
        ? new Map(result.selectedVersions.map((version) => [version.lineId, version]))
        : null;
    if (result?.status === 'applied')
      for (const change of result.changes) {
        const before = used.get(change.productId);
        const minor = BigInt(change.consumed.minor);
        used.set(change.productId, {
          productId: change.productId,
          dimension: change.consumed.dimension,
          minor: (before?.minor ?? BigInt(0)) + minor,
        });
      }
    for (const line of event?.lines ?? []) {
      const clover = event && isClover(event);
      const mark = (kind: 'item' | 'option', id: string) =>
        clover
          ? markName.get(scoped(event!.source.environment, event!.source.merchantId, kind, id))
          : undefined;
      const fallbackItem = (clover ? 'Clover item ' : 'Item ') + line.externalItemId;
      const fallbackOption = (id: string) => mark('option', id) || `Option ${id}`;
      const selected = taken?.get(line.externalLineId);
      if (selected) {
        items.push({
          name: fallbackItem,
          quantity: line.quantity,
          status: 'taken',
          recipeId: selected.recipeId,
          versionId: selected.recipeVersionId,
          options: [
            ...selected.modifiers.map((m) => ({
              name: '',
              status: 'taken' as const,
              recipeId: selected.recipeId,
              modifierId: m.modifierId,
            })),
            ...line.modifiers
              .filter((m) => mark('option', m.externalModifierId) !== undefined)
              .map((m) => ({
                name: fallbackOption(m.externalModifierId),
                status: 'not_tracked' as const,
              })),
          ],
        });
        continue;
      }
      // Not taken: resolve the link as sales processing would now.
      let recipeId: string | undefined;
      if (event && isLocalRecipe(event)) recipeId = line.externalItemId;
      else if (clover)
        recipeId = itemRecipe.get(
          scoped(event!.source.environment, event!.source.merchantId, line.externalItemId),
        );
      else recipeId = registerRecipe.get(line.externalItemId);
      const itemMark =
        recipeId && row.state !== 'applied' ? undefined : mark('item', line.externalItemId);
      // An applied sale's untaken line was Not tracked when it was applied.
      const status: SaleLineStatus = recipeId
        ? row.state === 'applied'
          ? 'not_tracked'
          : 'linked'
        : itemMark !== undefined || row.state === 'applied'
          ? 'not_tracked'
          : 'waiting';
      const options: Option[] = [];
      for (const m of line.modifiers) {
        const id = m.externalModifierId;
        if (status !== 'linked' || !recipeId) {
          options.push({ name: fallbackOption(id), status });
          continue;
        }
        let modifierId: string | null | undefined;
        if (event!.source.provider === 'pantrack-manual') modifierId = id;
        else if (clover) {
          const scope = [event!.source.environment, event!.source.merchantId] as const;
          modifierId = modifierLink.get(scoped(...scope, line.externalItemId, id));
          if (!modifierId && hasOptionLink.has(scoped(...scope, id)))
            modifierId = await viaOptionLink(event!, recipeId, id);
        }
        if (modifierId) options.push({ name: '', status: 'linked', recipeId, modifierId });
        else if (mark('option', id) !== undefined)
          options.push({ name: fallbackOption(id), status: 'not_tracked' });
        else options.push({ name: fallbackOption(id), status: 'waiting' });
      }
      items.push({
        name: itemMark || fallbackItem,
        quantity: line.quantity,
        status,
        // Named by its Not tracked mark when it has one, else by its recipe.
        recipeId: status === 'linked' || itemMark === undefined ? recipeId : undefined,
        options,
      });
    }
    drafts.set(row.event_key, {
      items,
      used: [...used.values()],
      unreadable: !!event?.unreadable || !event,
    });
  }

  // Names: the recipe version used, else the recipe's current name; option and product names.
  const recipeIds = new Set<string>(),
    productIds = new Set<string>();
  for (const draft of drafts.values()) {
    for (const item of draft.items) {
      if (item.recipeId) recipeIds.add(item.recipeId);
      for (const option of item.options) if (option.recipeId) recipeIds.add(option.recipeId);
    }
    for (const u of draft.used) productIds.add(u.productId);
  }
  const [versions, lineages, products] = await Promise.all([
    recipeIds.size
      ? all<{ recipe_id: string; id: string; version: number; status: string; name: string }>(
          'SELECT recipe_id,id,version,status,name FROM recipe_versions WHERE company_id=? AND recipe_id IN (SELECT value FROM json_each(?))',
          ids(recipeIds),
        )
      : [],
    recipeIds.size
      ? all<{ recipe_id: string; id: string; name: string }>(
          'SELECT recipe_id,id,name FROM recipe_modifier_lineages WHERE company_id=? AND recipe_id IN (SELECT value FROM json_each(?))',
          ids(recipeIds),
        )
      : [],
    productIds.size
      ? db
          .prepare(
            'SELECT id,data FROM products WHERE owner=? AND id IN (SELECT value FROM json_each(?))',
          )
          .bind(companyId, ids(productIds))
          .all<{ id: string; data: string }>()
          .then((result) => result.results)
      : [],
  ]);
  const versionName = new Map(versions.map((v) => [`${v.recipe_id}\u0000${v.id}`, v.name]));
  const currentName = new Map<string, { name: string; rank: number }>();
  for (const v of versions) {
    const rank = (v.status === 'active' ? 1_000_000_000 : 0) + v.version;
    const known = currentName.get(v.recipe_id);
    if (!known || rank > known.rank) currentName.set(v.recipe_id, { name: v.name, rank });
  }
  const optionName = new Map(lineages.map((l) => [`${l.recipe_id}\u0000${l.id}`, l.name]));
  const productName = new Map<string, string>();
  for (const p of products)
    try {
      const name = (JSON.parse(p.data) as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) productName.set(p.id, name.trim());
    } catch {
      // Falls back below.
    }

  const out: Record<string, SaleDetail> = {};
  for (const [key, draft] of drafts) {
    out[key] = {
      items: draft.items.map((item) => ({
        name:
          (item.recipeId &&
            ((item.versionId && versionName.get(`${item.recipeId}\u0000${item.versionId}`)) ||
              currentName.get(item.recipeId)?.name)) ||
          item.name,
        quantity: item.quantity,
        status: item.status,
        options: item.options.map((option) => ({
          name:
            (option.recipeId &&
              option.modifierId &&
              optionName.get(`${option.recipeId}\u0000${option.modifierId}`)) ||
            option.name ||
            'An option',
          status: option.status,
        })),
      })),
      used: draft.used.map((u) => ({
        productId: u.productId,
        name: productName.get(u.productId) ?? 'A product',
        dimension: u.dimension,
        minor: u.minor.toString(),
      })),
      unreadable: draft.unreadable,
    };
  }
  return out;
}
