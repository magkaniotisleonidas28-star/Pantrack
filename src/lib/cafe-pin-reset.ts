// Café account step S3b (decision 0013): a forgotten Owner PIN is reset only through the
// café's email, never with the password, because managers will know the password.
// 1. Anyone at the café asks; Pantrack has the sign-in provider email a one-time link to the
//    café's owner account (Supabase's "Magic Link" email), at most 3 times an hour per café.
// 2. Opening the link signs that browser in and records a reset for that sign-in only.
// 3. Within 15 minutes that sign-in, and no other, may choose a new Owner PIN once.
import { database } from '@/db/raw';
import { AuthProviderError, supabase } from '@/lib/auth';
import { PinError } from '@/lib/cafe-pins';

export const RESET_WINDOW_MS = 15 * 60_000;
export const RESET_REQUESTS_PER_HOUR = 3;

/** e.g. "o•••@example.com", so the screen can say where the email went. */
export function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}•••@${domain}`;
}

export async function requestOwnerPinReset(input: {
  companyId: string;
  actor: string;
  now?: number;
}) {
  const now = input.now ?? Date.now(),
    db = database();
  const pins = await db
    .prepare("SELECT 1 AS found FROM cafe_pins WHERE company_id=? AND level='owner'")
    .bind(input.companyId)
    .first();
  if (!pins) throw new PinError('This café has no Owner PIN yet.', 409);
  const owners = (
    await db
      .prepare(
        "SELECT u.email FROM memberships m JOIN auth_users u ON u.id=m.user_id WHERE m.company_id=? AND m.role='owner' ORDER BY u.email",
      )
      .bind(input.companyId)
      .all<{ email: string }>()
  ).results;
  if (!owners.length) throw new PinError('This café has no owner account to email.', 409);
  // Counted before sending, in one statement, so requests sent at once can't pass the limit.
  const counted = await db
    .prepare(
      `INSERT INTO security_audit(id,company_id,actor,action,target,created)
        SELECT ?,?,?,'pin.reset_requested','',? WHERE (SELECT count(*) FROM security_audit
          WHERE company_id=? AND action='pin.reset_requested' AND created>?)<?`,
    )
    .bind(
      crypto.randomUUID(),
      input.companyId,
      input.actor,
      now,
      input.companyId,
      now - 60 * 60_000,
      RESET_REQUESTS_PER_HOUR,
    )
    .run();
  if (!counted.meta.changes)
    throw new PinError(
      'A reset email was already sent several times this hour. Check the café inbox, or try again later.',
      429,
    );
  for (const { email } of owners)
    try {
      await supabase('/otp', { email, create_user: false });
    } catch (error) {
      if (error instanceof AuthProviderError && error.status === 429)
        throw new PinError('The email service is busy. Try again in a few minutes.', 429);
      throw new PinError('Couldn’t send the email. Try again in a few minutes.', 503);
    }
  return { sentTo: owners.map(({ email }) => maskEmail(email)) };
}

/** Called when the emailed link signed a browser in: that sign-in may reset once. */
export async function grantPinReset(sessionHash: string, userId: string, now = Date.now()) {
  await database()
    .prepare(
      'INSERT INTO cafe_pin_resets(session_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)',
    )
    .bind(sessionHash, userId, now, now + RESET_WINDOW_MS)
    .run();
}

/** When this sign-in's reset runs out, or null when it has none left. */
export async function pinResetUntil(sessionHash: string | undefined, now = Date.now()) {
  if (!sessionHash) return null;
  const row = await database()
    .prepare(
      'SELECT expires_at FROM cafe_pin_resets WHERE session_hash=? AND used_at IS NULL AND expires_at>?',
    )
    .bind(sessionHash, now)
    .first<{ expires_at: number }>();
  return row?.expires_at ?? null;
}
