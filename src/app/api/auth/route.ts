import { UserFacingError, userFacingMessage } from '@/lib/user-facing-error';
import { SessionUnavailableError, sessionUnavailableResponse } from '@/lib/auth-availability';
import {
  appOrigin,
  audit,
  AuthProviderError,
  cookieValue,
  createSession,
  csrf,
  hash,
  sessionCookie,
  sessionFromHeaders,
  supabase,
  verifyToken,
} from '@/lib/auth';
import {
  beginPasswordRecovery,
  captureAuthenticationFence,
  finishPasswordRecovery,
} from '@/lib/auth-session-fence';
import { deviceCookie, deviceSessionFromHeaders, disconnectDevice } from '@/lib/cafe-devices';
import { grantPinReset } from '@/lib/cafe-pin-reset';
import { database } from '@/db/raw';
import {
  isValidNewPassword,
  NEW_PASSWORD_MIN_LENGTH,
  NEW_PASSWORD_REQUIREMENT,
} from '@/lib/password-policy';
import { z } from 'zod';
const newPassword = z.string().min(NEW_PASSWORD_MIN_LENGTH).max(1024).refine(isValidNewPassword);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('signin'),
    email: z.string().email().max(254),
    password: z.string().min(1).max(1024),
  }),
  z.object({
    action: z.literal('signup'),
    email: z.string().email().max(254),
    password: newPassword,
  }),
  z.object({ action: z.literal('recover'), email: z.string().email().max(254) }),
  z.object({
    action: z.literal('verify'),
    token_hash: z.string().min(1).max(2000),
    // 'pin' is the café Owner PIN reset email (cafe-pin-reset.ts): an email sign-in.
    type: z.enum(['signup', 'recovery', 'pin']),
  }),
  z.object({ action: z.literal('password'), password: newPassword }),
  z.object({ action: z.literal('reauthenticate'), password: z.string().min(1).max(1024) }),
  z.object({ action: z.literal('signout') }),
]);

function reply(body: unknown, ...cookies: string[]) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { headers });
}

export async function POST(req: Request) {
  if (!csrf(req)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  try {
    if (new URL(req.url).origin !== appOrigin())
      return Response.json({ error: 'Invalid application origin.' }, { status: 403 });
    const b = input.parse(await req.json());
    const fence = ['signin', 'reauthenticate', 'verify'].includes(b.action)
      ? await captureAuthenticationFence()
      : null;
    // D1 revocation must still work when remote session verification is down.
    const session = await sessionFromHeaders(req.headers).catch((error) => {
        if (b.action === 'signout' && error instanceof SessionUnavailableError) return null;
        throw error;
      }),
      db = database();
    if (b.action === 'signout') {
      const raw = cookieValue(
        req.headers,
        appOrigin().startsWith('https:') ? '__Host-pantrack' : 'pantrack_local',
      );
      // Revocation must work even when the provider is offline or the token expired.
      if (/^[a-f0-9]{64}$/.test(raw))
        await db
          .prepare('DELETE FROM auth_sessions WHERE hash=?')
          .bind(await hash(raw))
          .run();
      if (session) {
        await db.batch([
          db.prepare('DELETE FROM auth_sessions WHERE hash=?').bind(session.sessionHash),
          audit(null, session.userId, 'session.revoked'),
        ]);
        try {
          await supabase('/logout?scope=local', {}, session.accessToken);
        } catch {
          /* Local revocation is authoritative for Pantrack. */
        }
      }
      // Signing out on a café device ends that device too (decision 0013).
      const device = await deviceSessionFromHeaders(req.headers).catch(() => null);
      if (device?.deviceId && device.deviceCompanyId)
        await disconnectDevice({
          companyId: device.deviceCompanyId,
          id: device.deviceId,
          actor: device.userId,
        });
      return reply({ ok: true }, sessionCookie('', 0), deviceCookie(''));
    }
    if (b.action === 'signup' || b.action === 'recover') {
      // Identical response for existing and unknown addresses.
      await supabase(b.action === 'signup' ? '/signup' : '/recover', {
        email: b.email,
        ...('password' in b ? { password: b.password } : {}),
      });
      return reply({
        message: 'If eligible, you will receive an email. Follow its link to continue.',
      });
    }
    if (b.action === 'password') {
      if (!session?.recovery)
        return Response.json({ error: 'Open a fresh password recovery link.' }, { status: 403 });
      const attempt = await beginPasswordRecovery(session);
      try {
        await supabase('/user', { password: b.password }, session.accessToken, 'PUT');
      } catch (e) {
        await finishPasswordRecovery(
          attempt,
          e instanceof AuthProviderError && !e.uncertain ? 'failed' : 'unknown',
        );
        throw e;
      }
      await finishPasswordRecovery(attempt, 'recovered');
      try {
        await supabase('/logout?scope=global', {}, session.accessToken);
      } catch {
        /* The durable fence is authoritative. */
      }
      return reply(
        { message: 'Password updated. Sign in with your new password.' },
        sessionCookie('', 0),
      );
    }
    if (!fence) throw new UserFacingError('Authentication unavailable.');
    if (b.action === 'reauthenticate') {
      if (!session || session.recovery)
        return Response.json({ error: 'Please sign in.' }, { status: 401 });
      const result = await supabase('/token?grant_type=password', {
        email: session.email,
        password: b.password,
      });
      const verified = await verifyToken(
        z.object({ access_token: z.string() }).parse(result).access_token,
      );
      if (verified.userId !== session.userId)
        throw new UserFacingError('Identity changed. Please sign in again.');
      const fresh = await createSession(result, fence, false, session.sessionHash, session.userId);
      return reply({ ok: true }, sessionCookie(fresh.token, fresh.seconds));
    }
    const result =
      b.action === 'signin'
        ? await supabase('/token?grant_type=password', { email: b.email, password: b.password })
        : await supabase('/verify', {
            token_hash: b.token_hash,
            type: b.type === 'pin' ? 'email' : b.type,
          });
    const recovery = b.action === 'verify' && b.type === 'recovery';
    const fresh = await createSession(result, fence, recovery, session?.sessionHash);
    // Only the sign-in this email link made may choose a new Owner PIN, once, for a short time.
    const pinReset = b.action === 'verify' && b.type === 'pin';
    if (pinReset) await grantPinReset(await hash(fresh.token), fresh.user.userId);
    return reply({ ok: true, recovery, pinReset }, sessionCookie(fresh.token, fresh.seconds));
  } catch (e) {
    if (e instanceof SessionUnavailableError) return sessionUnavailableResponse();
    return Response.json(
      {
        error:
          e instanceof z.ZodError
            ? 'Check your email and password. ' + NEW_PASSWORD_REQUIREMENT
            : userFacingMessage(e, 'Authentication unavailable.'),
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
