// Expiry reminders (R3c, decision 0016). Pantrack doesn't know which carton was used, so it
// assumes the oldest stock goes first: what is on hand now is counted as the newest deliveries'.
// A dated delivery is still on the shelf only for the part newer deliveries don't account for.
import { daysBetween, shortDay, validDay } from './delivery-dates';
import type { ExactQuantity } from './inventory-consumption-contract';

/** "Use soon" from this many days before the use-by date. */
export const USE_SOON_DAYS = 2;

export type ExpiryKind = 'expired' | 'use_soon';

/** A stock addition, newest first or in any order: a delivery (dated or not) or a supplier receipt. */
export type StockAddition = Readonly<{
  eventId: string;
  effectiveAt: string;
  recordedAt: string;
  addedMinor: string;
  /** The delivery's use-by day, or null when it has none. */
  useBy: string | null;
  /** Recorded as waste from its reminder: none of it is left. */
  cleared?: boolean;
}>;

export type DeliveryLeft = Readonly<{
  eventId: string;
  receivedAt: string;
  useBy: string;
  leftMinor: string;
}>;

/**
 * What is left of each dated delivery: on hand is given to the newest additions first, each up
 * to what it added. Older stock (opening counts, undated deliveries) takes what remains. A
 * cleared delivery has nothing left, so it takes none.
 */
export function whatIsLeft(
  onHandMinor: string,
  additions: readonly StockAddition[],
): DeliveryLeft[] {
  let remaining = BigInt(onHandMinor);
  const left: DeliveryLeft[] = [];
  const newestFirst = [...additions].sort(
    (a, b) =>
      b.effectiveAt.localeCompare(a.effectiveAt) ||
      b.recordedAt.localeCompare(a.recordedAt) ||
      b.eventId.localeCompare(a.eventId),
  );
  for (const addition of newestFirst) {
    if (remaining <= BigInt(0)) break;
    const added = BigInt(addition.addedMinor);
    if (added <= BigInt(0) || addition.cleared) continue;
    const share = added < remaining ? added : remaining;
    remaining -= share;
    if (addition.useBy)
      left.push({
        eventId: addition.eventId,
        receivedAt: addition.effectiveAt,
        useBy: addition.useBy,
        leftMinor: share.toString(),
      });
  }
  return left;
}

/** This device's calendar day, YYYY-MM-DD. */
export function localDay(at = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/**
 * The day reminders are worked out for: the device's own day when it is within a day of the
 * server's (UTC) day, otherwise the server's.
 */
export function reminderDay(requested: string | null, now: Date): string {
  const server = now.toISOString().slice(0, 10);
  return requested && validDay(requested) && Math.abs(daysBetween(server, requested)) <= 1
    ? requested
    : server;
}

/** "expired" from the use-by day, "use_soon" from 2 days before, otherwise null. */
export function expiryKind(useBy: string, today: string): ExpiryKind | null {
  const days = daysBetween(today, useBy);
  return days <= 0 ? 'expired' : days <= USE_SOON_DAYS ? 'use_soon' : null;
}

export type ExpiryReminder = Readonly<{
  kind: ExpiryKind;
  productId: string;
  /** The delivery: `movement:<operation id>`. */
  eventId: string;
  receivedAt: string;
  useBy: string;
  left: ExactQuantity;
  /** "about 2 cartons" or "1.5 L": for reading, never for saving. */
  leftText: string;
  /** What "Record as waste" fills in: the amount left in the product's stock unit. */
  waste: Readonly<{ expectedVersion: number; unitId: string; unitLabel: string; amount: string }>;
}>;

/** Expired first, then use soon; the earliest date first within each. */
export function sortReminders(reminders: ExpiryReminder[]): ExpiryReminder[] {
  return reminders.sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === 'expired' ? -1 : 1) ||
      a.useBy.localeCompare(b.useBy) ||
      a.productId.localeCompare(b.productId) ||
      a.eventId.localeCompare(b.eventId),
  );
}

const WEEKDAY = { weekday: 'long', timeZone: 'UTC' } as const;

/** "today", "tomorrow", "yesterday", a weekday within a week, or a short date. */
export function relativeUseBy(useBy: string, today: string): string {
  const days = daysBetween(today, useBy);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 1 && days < 7)
    return new Date(useBy + 'T12:00:00Z').toLocaleDateString('en-US', WEEKDAY);
  return shortDay(useBy, today);
}

/** One short line: "about 2 cartons · use by tomorrow" or "1.5 L · expired yesterday". */
export function reminderLine(reminder: ExpiryReminder, today: string): string {
  const when = relativeUseBy(reminder.useBy, today);
  return `${reminder.leftText} · ${reminder.kind === 'expired' ? 'expired' : 'use by'} ${when}`;
}

/** Which delivery it came from, on the device's own calendar. */
export function reminderHint(reminder: ExpiryReminder): string {
  const day = new Date(reminder.receivedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return `From the delivery on ${day}`;
}
