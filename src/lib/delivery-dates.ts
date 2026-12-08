// Expiry dates (R3b, decision 0016). A product can "keep for N days"; each delivery of it then
// gets a use-by date: the delivery day + N, or the date printed on the package when typed.
// Shared by the Receive form and the server, which checks what the form sends.

/** The longest "Keeps for" a product can have, in days. */
export const KEEPS_FOR_MAX_DAYS = 730;
/** A typed package date can be at most this many days after the delivery. */
export const PRINTED_MAX_DAYS_AHEAD = 3 * 366;

const DAY_MS = 86_400_000;

export type UseBy = Readonly<{ date: string; printed: boolean }>;

/** A real calendar day written YYYY-MM-DD. */
export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(value + 'T00:00:00Z');
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
}

/** A whole number of days between 1 and the maximum. */
export function validKeepsFor(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= KEEPS_FOR_MAX_DAYS;
}

/** The calendar day `days` after `day` (both YYYY-MM-DD). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both YYYY-MM-DD; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS);
}

/** The form's use-by date: the local delivery day (from a datetime-local value) + N days. */
export function calculatedUseBy(localDeliveryTime: string, keepsForDays: number): string | null {
  const day = localDeliveryTime.slice(0, 10);
  return validDay(day) && validKeepsFor(keepsForDays) ? addDays(day, keepsForDays) : null;
}

/** Why a typed package date can't be used, or null when it can. `deliveryDay` is local. */
export function printedDateProblem(date: string, deliveryDay: string): string | null {
  if (!validDay(date)) return 'Enter the date on the package.';
  const ahead = daysBetween(deliveryDay, date);
  if (ahead < 0) return 'The package date is before the delivery. Check it.';
  if (ahead > PRINTED_MAX_DAYS_AHEAD) return 'The package date is over 3 years away. Check it.';
  return null;
}

/**
 * The server's check of what the form sent. It knows the delivery time in UTC, not the café's
 * own day, so it allows the day either side (any time zone is within a day of UTC).
 */
export function checkUseBy(useBy: UseBy, effectiveAt: string, keepsForDays: number): string | null {
  const at = Date.parse(effectiveAt);
  if (Number.isNaN(at)) return 'Check the delivery time.';
  const utcDay = new Date(at).toISOString().slice(0, 10);
  if (!validDay(useBy.date)) return 'Enter a real date.';
  if (!useBy.printed) {
    const off = daysBetween(addDays(utcDay, keepsForDays), useBy.date);
    return Math.abs(off) <= 1 ? null : 'The use-by date doesn’t match the delivery day. Refresh and try again.';
  }
  const ahead = daysBetween(utcDay, useBy.date);
  if (ahead < -1) return 'The package date is before the delivery. Check it.';
  if (ahead > PRINTED_MAX_DAYS_AHEAD + 1) return 'The package date is over 3 years away. Check it.';
  return null;
}

/** "Dec 15", or "Dec 15, 2027" when it isn't this year (`today` is YYYY-MM-DD). */
export function shortDay(day: string, today: string): string {
  const at = new Date(day + 'T12:00:00Z');
  return at.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}
