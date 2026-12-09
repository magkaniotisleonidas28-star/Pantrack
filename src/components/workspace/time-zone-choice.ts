import { validTimeZone } from '@/lib/po-cart-spending-limits-contract';

/**
 * This device's time zone, used only to preselect the café zone before the owner saves it.
 * Empty when the browser reports none or one the server would refuse.
 */
export function deviceTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && validTimeZone(zone) ? zone : '';
  } catch {
    return '';
  }
}

/** Every zone the browser knows, plus any given (a saved alias such as UTC), sorted. */
export function timeZoneChoices(...keep: (string | null | undefined)[]): string[] {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    // Older browsers: the kept zones are still offered.
  }
  return [...new Set([...zones, 'UTC', ...keep.filter((zone): zone is string => !!zone)])].sort();
}
