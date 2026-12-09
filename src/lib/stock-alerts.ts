import type { ExpiryReminder } from './expiry-reminders';
import type { SupplierSchedule } from './stock-levels';

/**
 * R2b (decision 0015): alerts inside Pantrack for managers and the owner.
 *
 * - **Ran out:** an open "We ran out" report, until a manager confirms or dismisses it.
 * - **Urgent:** stock will probably run out before the soonest delivery, even if ordered now.
 * - **Running low:** stock will probably run out before the next regular order would arrive
 *   (delivery days + days between orders).
 *
 * Days left = what Pantrack thinks is on hand ÷ the measured everyday use the restocking
 * suggestions use. Alerts read records only; they never change stock or orders, and never carry
 * prices or costs.
 */

export type AlertKind = 'ran_out' | 'urgent' | 'low';

export type RunOutProjection = Readonly<{
  kind: 'urgent' | 'low' | null;
  daysLeft: number;
  /** When the stock will probably run out at the measured rate. */
  runOutAt: string;
  /** The supplier with the soonest delivery, whose schedule decided the alert. */
  supplier: SupplierSchedule;
}>;

export type StockAlert = Readonly<{
  kind: AlertKind;
  productId: string;
  /** For "ran out": when the first open report was made, and how many are open. */
  reportedAt: string | null;
  reports: number;
  /** For "urgent" and "running low". */
  daysLeft: number | null;
  runOutAt: string | null;
  supplierName: string | null;
  deliveryDays: number | null;
  orderEveryDays: number | null;
}>;

export type StockAlertsView = Readonly<{
  alerts: readonly StockAlert[];
  /** Products with stock but no measured use or delivery schedule, so no projection. */
  notEnoughToSay: number;
  /** R3c: "Use soon" and "Expired" for what's left of dated deliveries. */
  expiry: readonly ExpiryReminder[];
}>;

const DAY_MS = 86_400_000;

/** The supplier that could deliver soonest; ties go to the shorter regular cycle, then the name. */
export function soonestSupplier(schedules: readonly SupplierSchedule[]): SupplierSchedule | null {
  return (
    [...schedules].sort(
      (a, b) =>
        a.deliveryDays - b.deliveryDays ||
        a.orderEveryDays - b.orderEveryDays ||
        a.supplierName.localeCompare(b.supplierName),
    )[0] ?? null
  );
}

/**
 * Projects when stock runs out. Returns null when there is nothing to project from: no stock left
 * (Stock and Home's To do already show it as out), no measured use, or no delivery schedule.
 */
export function projectRunOut(input: {
  onHandMinor: string;
  perDayMinor: string;
  schedules: readonly SupplierSchedule[];
  now: Date;
}): RunOutProjection | null {
  const onHand = Number(input.onHandMinor),
    perDay = Number(input.perDayMinor);
  if (!Number.isFinite(onHand) || !Number.isFinite(perDay) || onHand <= 0 || perDay <= 0)
    return null;
  const supplier = soonestSupplier(input.schedules);
  if (!supplier) return null;
  const daysLeft = onHand / perDay;
  const kind =
    daysLeft < supplier.deliveryDays
      ? 'urgent'
      : daysLeft < supplier.deliveryDays + supplier.orderEveryDays
        ? 'low'
        : null;
  return {
    kind,
    daysLeft: Math.round(daysLeft * 10) / 10,
    runOutAt: new Date(input.now.getTime() + daysLeft * DAY_MS).toISOString(),
    supplier,
  };
}

const ORDER: Readonly<Record<AlertKind, number>> = { ran_out: 0, urgent: 1, low: 2 };

/** Ran out first, then urgent, then running low; soonest to run out first within each. */
export function sortAlerts(alerts: StockAlert[]): StockAlert[] {
  return alerts.sort(
    (a, b) =>
      ORDER[a.kind] - ORDER[b.kind] ||
      (a.daysLeft ?? 0) - (b.daysLeft ?? 0) ||
      (a.reportedAt ?? '').localeCompare(b.reportedAt ?? '') ||
      a.productId.localeCompare(b.productId),
  );
}

const WEEKDAY = { weekday: 'long' } as const;

/**
 * "today", "tomorrow", a weekday within the week, or a date after that, in the device's time zone
 * (the café's tablet or the manager's phone).
 */
export function runOutDay(runOutAt: string, now: Date): string {
  const at = new Date(runOutAt);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(at) - midnight(now)) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return at.toLocaleDateString('en-US', WEEKDAY);
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const alertKindLabel: Readonly<Record<AlertKind, string>> = {
  ran_out: 'Ran out',
  urgent: 'Urgent',
  low: 'Running low',
};

/** One short line under the product name. */
export function alertLine(alert: StockAlert, now: Date): string {
  if (alert.kind === 'ran_out')
    return alert.reports > 1
      ? `Reported by your team · ${alert.reports} reports`
      : 'Reported by your team';
  const day = runOutDay(alert.runOutAt!, now);
  return `Will probably run out by ${day}`;
}

/** A few words on why, from the supplier's delivery days. */
export function alertHint(alert: StockAlert): string {
  if (alert.kind === 'ran_out') return 'Confirm none is left, or dismiss.';
  const days = alert.deliveryDays ?? 0;
  const delivery =
    days === 0 ? 'same-day delivery' : `delivery takes ${days} day${days === 1 ? '' : 's'}`;
  return alert.kind === 'urgent'
    ? `Before a delivery could arrive · ${alert.supplierName}, ${delivery}`
    : `Add to the next order · ${alert.supplierName}, ${delivery}`;
}
