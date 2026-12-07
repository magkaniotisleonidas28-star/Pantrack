import { env } from 'cloudflare:workers';

/**
 * Café accounts switched on (decision 0013, step S6): each café uses one account with PINs.
 * A café without PINs sets them up when its owner signs in, and invitations are neither
 * made nor accepted. Existing members and invitations are kept, so turning this off switches
 * back. Only the exact literal "enabled" turns it on.
 */
export function cafeAccountsEnabled() {
  return (
    (env as unknown as { PANTRACK_CAFE_ACCOUNTS?: string }).PANTRACK_CAFE_ACCOUNTS === 'enabled'
  );
}
