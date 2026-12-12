import { z } from 'zod';
import { UserFacingError } from '@/lib/user-facing-error';
import { encrypt } from '@/lib/vendor-adapter';
import {
  CLOVER_NAME_LOOKUP_WAIT_MS,
  CloverHttpError,
  cloverConfig,
  cloverConnection,
  cloverJson,
  storedCloverAuth,
  withClover,
} from '@/lib/clover';
import { CloverUnreadableOrder, normalizeCloverOrder, type CloverOrder } from '@/lib/clover-orders';
import {
  PILOT_TOKEN_KIND,
  cloverPilotConfig,
  pilotTokenFingerprint,
  type PilotTokenSecret,
} from '@/lib/clover-pilot-token';

/** How many recent paid orders the first pilot check reads (decision 0014). */
export const PILOT_ORDER_CHECK_LIMIT = 5;
/**
 * How many of the newest payments are looked through for the orders they paid.
 * On Clover's live system (pilot, 2026-12-11) the order list can't be filtered
 * by payment state, and it shows every order as OPEN even when the order's own
 * details say PAID. Successful payments name their orders reliably.
 */
export const PILOT_PAYMENT_SCAN_LIMIT = 20;

const NOT_AVAILABLE = 'Connecting with a café’s Clover token isn’t available for this company.';

// Clover reads are always GET (cloverJson's default) with the token as a bearer.
const read = (url: string, token: string) =>
  cloverJson(url, { headers: { Authorization: 'Bearer ' + token } });

function describeFailure(error: unknown, what: string): never {
  if (error instanceof CloverHttpError) {
    if (error.status === 401 || error.status === 403)
      throw new UserFacingError(
        what === 'merchant'
          ? 'This token can’t read the expected Clover account. Check the token and the merchant ID, then verify again.'
          : `The token is missing read access to ${what}. Make a token with read access to Merchant, Orders, Inventory and Payments.`,
      );
    throw error;
  }
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    throw new UserFacingError('Clover returned unexpected details. Try again shortly.');
  if (error instanceof UserFacingError) throw error;
  throw new UserFacingError('Pantrack could not reach Clover to check the token. Try again shortly.');
}

const page = z.object({ elements: z.array(z.unknown()).max(100) });

/**
 * Connects the pilot café with its own read-only Clover token, or verifies it
 * again after the token changed (decision 0014). Only GET requests are sent:
 * the merchant must be the expected one, and one small read each of orders,
 * items and payments must work. Nothing is saved unless every check passes.
 *
 * A saved Clover sign-in connection is never replaced, and no sales starting
 * point is set: importing sales is a later step.
 */
export async function connectPilotToken(db: D1Database, companyId: string, actor: string) {
  const config = cloverPilotConfig();
  if (!config || config.companyId !== companyId) throw new UserFacingError(NOT_AVAILABLE);
  const environment = cloverConfig().environment,
    existing = await cloverConnection(companyId);
  if (existing) {
    if (existing.lease_until > Date.now())
      throw new UserFacingError('Wait for the current Clover request to finish.');
    if ((await storedCloverAuth(existing)).kind !== 'pilot_token')
      throw new UserFacingError(
        'This café is connected through Clover sign-in. Disconnect it before using a café token.',
      );
  }
  const elsewhere = await db
    .prepare(
      'SELECT 1 AS found FROM clover_connections WHERE environment=? AND merchant_id=? AND company_id<>?',
    )
    .bind(environment, config.merchantId, companyId)
    .first();
  if (elsewhere)
    throw new UserFacingError('This Clover account is already connected to another company.');

  const base =
    cloverConfig().api + '/v3/merchants/' + encodeURIComponent(config.merchantId);
  let merchant: { id: string };
  try {
    merchant = z.object({ id: z.string() }).parse(await read(base, config.token));
  } catch (error) {
    describeFailure(error, 'merchant');
  }
  if (merchant.id !== config.merchantId)
    throw new UserFacingError(
      'This token can’t read the expected Clover account. Check the token and the merchant ID, then verify again.',
    );
  for (const [path, what] of [
    ['/orders?limit=1', 'Orders'],
    ['/items?limit=1', 'Inventory'],
    ['/payments?limit=1', 'Payments'],
  ] as const) {
    try {
      page.parse(await read(base + path, config.token));
    } catch (error) {
      describeFailure(error, what);
    }
  }

  const secret: PilotTokenSecret = {
      kind: PILOT_TOKEN_KIND,
      fingerprint: await pilotTokenFingerprint(config.token),
    },
    sealed = await encrypt(JSON.stringify(secret), 'clover:' + companyId),
    now = Date.now(),
    at = new Date(now).toISOString();
  // A new connection never replaces one saved meanwhile, and verifying again
  // only replaces the exact pilot connection that was checked above.
  const save = existing
    ? db
        .prepare(
          'UPDATE clover_connections SET merchant_id=?,environment=?,secret=?,last_checked=? WHERE company_id=? AND secret=? AND lease_until<?',
        )
        .bind(config.merchantId, environment, sealed, at, companyId, existing.secret, now)
    : db
        .prepare(
          'INSERT INTO clover_connections(company_id,merchant_id,environment,secret,connected,last_checked,lease_until) VALUES (?,?,?,?,?,?,0) ON CONFLICT DO NOTHING',
        )
        .bind(companyId, config.merchantId, environment, sealed, at, at);
  const saved = 'EXISTS(SELECT 1 FROM clover_connections WHERE company_id=? AND secret=?)';
  await db.batch([
    save,
    // A token that works again clears an earlier "Clover access was removed" notice.
    db
      .prepare(`DELETE FROM clover_access_removals WHERE company_id=? AND ${saved}`)
      .bind(companyId, companyId, sealed),
    db
      .prepare(
        `INSERT INTO security_audit(id,company_id,actor,action,target,created) SELECT ?,?,?,?,?,? WHERE ${saved}`,
      )
      .bind(
        crypto.randomUUID(),
        companyId,
        actor,
        'clover.pilot_token_verified',
        '',
        now,
        companyId,
        sealed,
      ),
  ]);
  const row = await db
    .prepare('SELECT 1 AS found FROM clover_connections WHERE company_id=? AND secret=?')
    .bind(companyId, sealed)
    .first();
  if (!row) throw new UserFacingError('The Clover connection changed meanwhile. Try again.');
  return { merchantId: config.merchantId };
}

const text = (value: unknown) =>
  typeof value === 'string' && value.length ? value.slice(0, 200) : null;
const whole = (value: unknown) => (Number.isSafeInteger(value) ? (value as number) : null);
const time = (value: unknown) => {
  const ms = whole(value);
  return ms !== null && ms > 0 ? new Date(ms).toISOString() : null;
};
const elements = (value: unknown): Record<string, unknown>[] => {
  const list = (value as { elements?: unknown } | null | undefined)?.elements;
  return Array.isArray(list)
    ? list.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
    : [];
};
const nested = (value: unknown, field: string) =>
  value && typeof value === 'object' ? (value as Record<string, unknown>)[field] : undefined;

export type PilotOrderReading =
  | { kind: 'sale'; lines: number }
  | { kind: 'other'; eventType: string }
  | { kind: 'skip' }
  | { kind: 'pause'; reason: string; message: string };

/** How Pantrack's own reader would treat this order. Nothing is recorded. */
function readingOf(order: CloverOrder): PilotOrderReading {
  try {
    const draft = normalizeCloverOrder(order, 0);
    if (!draft) return { kind: 'skip' };
    return draft.eventType === 'sale'
      ? { kind: 'sale', lines: draft.lines.length }
      : { kind: 'other', eventType: draft.eventType };
  } catch (error) {
    if (error instanceof CloverUnreadableOrder)
      return { kind: 'pause', reason: error.reason, message: error.message };
    return { kind: 'pause', reason: 'clover_unreadable_order', message: 'Clover order needs review.' };
  }
}

/**
 * Only what the owner compares with the Clover dashboard. Customer, employee,
 * card, tender and note details are never copied.
 */
function orderView(order: Record<string, unknown>) {
  return {
    id: text(order.id),
    createdAt: time(order.createdTime),
    modifiedAt: time(order.modifiedTime),
    paymentState: text(order.paymentState),
    state: text(order.state),
    total: whole(order.total),
    lines: elements(order.lineItems).map((line) => ({
      id: text(line.id),
      itemId: text(nested(line.item, 'id')),
      name: text(line.name),
      unitQty: whole(line.unitQty),
      price: whole(line.price),
      modifiers: elements(line.modifications).map((mod) => ({
        id: text(nested(mod.modifier, 'id')),
        name: text(mod.name),
        amount: whole(mod.amount),
      })),
    })),
    payments: elements(order.payments).map((payment) => ({
      id: text(payment.id),
      result: text(payment.result),
      amount: whole(payment.amount),
      tipAmount: whole(payment.tipAmount),
      createdAt: time(payment.createdTime),
    })),
    refunds: elements(order.refunds).map((refund) => ({
      id: text(refund.id),
      amount: whole(refund.amount),
      tipAmount: whole(refund.tipAmount),
      createdAt: time(refund.createdTime),
    })),
  };
}

const ORDER_ID = /^[A-Za-z0-9_-]{1,200}$/;

/**
 * Reads the pilot café's most recent paid orders with their lines, modifiers,
 * payments and refunds, for the owner to compare with the Clover dashboard
 * (decision 0014). GET requests only; no sale is recorded and no stock changes.
 */
export async function checkRecentPilotOrders(companyId: string) {
  const connection = await cloverConnection(companyId);
  if (!connection) throw new UserFacingError('Connect Clover first.');
  if ((await storedCloverAuth(connection)).kind !== 'pilot_token')
    throw new UserFacingError('This check is for a café connected with its own Clover token.');
  const api = cloverConfig().api;
  return withClover(
    companyId,
    async (c, token) => {
      const base = api + '/v3/merchants/' + encodeURIComponent(c.merchant_id) + '/orders';
      // The orders behind the newest successful payments, newest first. Each
      // order's own details then say whether it is paid (see the limit above).
      const list = new URL(
        api + '/v3/merchants/' + encodeURIComponent(c.merchant_id) + '/payments',
      );
      list.searchParams.set('orderBy', 'createdTime DESC');
      list.searchParams.set('limit', String(PILOT_PAYMENT_SCAN_LIMIT));
      const ids = [
        ...new Set(
          page
            .parse(await read(list.href, token))
            .elements.filter((entry) => nested(entry, 'result') === 'SUCCESS')
            .map((entry) => nested(nested(entry, 'order'), 'id'))
            .filter((id): id is string => typeof id === 'string' && ORDER_ID.test(id)),
        ),
      ].slice(0, PILOT_ORDER_CHECK_LIMIT);
      const orders = [];
      for (const id of ids) {
        const detail = await read(
          base + '/' + encodeURIComponent(id) + '?expand=lineItems,lineItems.modifications,payments,refunds',
          token,
        );
        if (!detail || typeof detail !== 'object' || (detail as { id?: unknown }).id !== id) {
          orders.push({
            ...orderView({ id }),
            reading: {
              kind: 'pause',
              reason: 'clover_unreadable_order',
              message: 'Clover’s order details didn’t match the list.',
            } as PilotOrderReading,
          });
          continue;
        }
        const order = detail as Record<string, unknown>;
        orders.push({ ...orderView(order), reading: readingOf(order as unknown as CloverOrder) });
      }
      return { merchantId: c.merchant_id, checkedAt: new Date().toISOString(), orders };
    },
    { waitMs: CLOVER_NAME_LOOKUP_WAIT_MS },
  );
}
