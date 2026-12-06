import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { UserFacingError } from '@/lib/user-facing-error';
import { digest } from '@/lib/vendor-adapter';

/**
 * The pilot café's own read-only Clover token (decision 0014, step P6a).
 *
 * The token, the Pantrack company and the Clover merchant are pilot-site
 * secrets the owner types into Cloudflare. The token never passes through the
 * browser, Pantrack's API or its database: the connection row keeps only an
 * encrypted fingerprint, so a changed or removed secret stops every read until
 * the owner verifies again. This module has no Clover requests of its own.
 */
export const PILOT_TOKEN_KIND = 'pilot_merchant_token';

/** What the connection row's encrypted secret holds for a pilot token. */
export const pilotTokenSecret = z
  .object({ kind: z.literal(PILOT_TOKEN_KIND), fingerprint: z.string().regex(/^[0-9a-f]{32}$/) })
  .strict();
export type PilotTokenSecret = z.infer<typeof pilotTokenSecret>;

const MERCHANT_ID = /^[A-Za-z0-9_-]{1,100}$/;

export type CloverPilotConfig = { token: string; companyId: string; merchantId: string };

/**
 * The pilot settings, or null when any is missing or unusable. The token method
 * is only for Clover's live system on the pilot site; the sandbox and the
 * development site keep Clover's sign-in only.
 */
export function cloverPilotConfig(): CloverPilotConfig | null {
  const settings = env as unknown as Record<string, string | undefined>;
  const token = settings.CLOVER_PILOT_MERCHANT_TOKEN?.trim() ?? '',
    companyId = settings.CLOVER_PILOT_COMPANY_ID?.trim() ?? '',
    merchantId = settings.CLOVER_PILOT_MERCHANT_ID?.trim() ?? '';
  if (
    settings.CLOVER_ENVIRONMENT !== 'production' ||
    !settings.VENDOR_ENCRYPTION_KEY ||
    !/^[\x21-\x7e]{8,4000}$/.test(token) ||
    !companyId ||
    companyId.length > 200 ||
    !MERCHANT_ID.test(merchantId)
  )
    return null;
  return { token, companyId, merchantId };
}

/** Whether this company is the one the pilot token is set up for. */
export function pilotTokenAvailable(companyId: string) {
  return cloverPilotConfig()?.companyId === companyId;
}

/** A one-way fingerprint of the token, so a changed secret is noticed. */
export async function pilotTokenFingerprint(token: string) {
  return (await digest('clover-pilot-token:' + token)).slice(0, 32);
}

export class PilotTokenUnavailable extends UserFacingError {
  constructor() {
    super('The café’s Clover token changed or is switched off. Use Verify again.');
    this.name = 'PilotTokenUnavailable';
  }
}

/**
 * The token to read Clover with for a saved pilot connection. It is refused
 * before any Clover request when the settings no longer match what the owner
 * verified: another company or merchant, a removed secret, or a new token.
 */
export async function pilotTokenFor(
  companyId: string,
  merchantId: string,
  stored: PilotTokenSecret,
) {
  const config = cloverPilotConfig();
  if (
    !config ||
    config.companyId !== companyId ||
    config.merchantId !== merchantId ||
    (await pilotTokenFingerprint(config.token)) !== stored.fingerprint
  )
    throw new PilotTokenUnavailable();
  return config.token;
}
