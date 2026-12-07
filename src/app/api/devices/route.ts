import { z } from 'zod';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import { recentlyVerified, sessionCookie } from '@/lib/auth';
import {
  DEVICE_KINDS,
  DeviceError,
  deviceCookie,
  disconnectDevice,
  listDevices,
  registerDevice,
} from '@/lib/cafe-devices';
import {
  PinError,
  changePin,
  deviceActive,
  lockDevice,
  pinsStatus,
  recentPinPauses,
  raiseDevice,
  setFirstPins,
  tryPin,
  type TryResult,
} from '@/lib/cafe-pins';
import { requestOwnerPinReset } from '@/lib/cafe-pin-reset';

// Café devices and PINs (decision 0013, steps S2a and S2b). Setting up a device, or the
// café's first PINs, needs a password sign-in from the last few minutes on the café's owner
// account. The owner (Owner level) lists and disconnects devices and changes PINs; changing
// the Owner PIN also needs the current one. Any device can unlock with a PIN, lock, report
// that it is in use, and sign itself out. PINs are never logged or sent back.
const companyId = z.string().min(1).max(200);
// Checked in detail by cafe-pins.ts; here only its shape, so a bad PIN never reaches a log.
const pin = z.string().max(16);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('register'),
    companyId,
    kind: z.enum(DEVICE_KINDS as [string, ...string[]]),
    name: z.string().trim().min(1).max(60),
  }),
  z.object({ action: z.literal('disconnect'), companyId, id: z.string().uuid() }),
  z.object({ action: z.literal('leave'), companyId }),
  z.object({ action: z.literal('setPins'), companyId, managerPin: pin, ownerPin: pin }),
  z.object({
    action: z.literal('changePin'),
    companyId,
    level: z.enum(['manager', 'owner']),
    pin,
    currentOwnerPin: pin.optional(),
  }),
  z.object({ action: z.literal('unlock'), companyId, pin }),
  z.object({ action: z.literal('lock'), companyId }),
  z.object({ action: z.literal('active'), companyId }),
  z.object({ action: z.literal('requestOwnerPinReset'), companyId }),
  z.object({ action: z.literal('resetOwnerPin'), companyId, pin }),
]);

const reply = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
};

async function handleGET(req: Request) {
  const user = (await getChatGPTUser())!;
  const id = new URL(req.url).searchParams.get('companyId')!;
  return reply({
    devices: await listDevices(id, user.deviceId),
    pins: await pinsStatus(id),
    pauses: await recentPinPauses(id),
  });
}

async function handlePOST(req: Request) {
  const user = (await getChatGPTUser())!;
  const b = input.parse(await req.json());
  try {
    if (b.action === 'leave') {
      if (!user.deviceId) return reply({ error: 'This browser is not a café device.' }, 400);
      await disconnectDevice({ companyId: b.companyId, id: user.deviceId, actor: user.userId });
      return reply({ ok: true }, 200, [deviceCookie('')]);
    }
    if (b.action === 'unlock' || b.action === 'lock' || b.action === 'active') {
      if (!user.deviceId || !user.deviceKind)
        return reply({ error: 'PINs are entered on a café device.' }, 400);
      if (b.action === 'lock') {
        await lockDevice(user.deviceId);
        return reply({ level: 'staff' });
      }
      if (b.action === 'active') {
        await deviceActive(user.deviceId, user.deviceKind);
        return reply({ ok: true });
      }
      const result = await tryPin({
        companyId: b.companyId,
        deviceId: user.deviceId,
        actor: user.userId,
        pin: b.pin,
      });
      if (result.status === 'right')
        await raiseDevice(user.deviceId, b.companyId, result.level, user.userId);
      return tried(result);
    }
    if (b.action === 'changePin') {
      // Owner level only reaches here (the route's gate). The Owner PIN also needs the current one.
      if (b.level === 'owner') {
        if (!user.deviceId || b.currentOwnerPin === undefined)
          return reply({ error: 'Enter the current Owner PIN.' }, 403);
        const check = await tryPin({
          companyId: b.companyId,
          deviceId: user.deviceId,
          actor: user.userId,
          pin: b.currentOwnerPin,
          only: 'owner',
        });
        if (check.status !== 'right') return tried(check);
      }
      await changePin({ companyId: b.companyId, actor: user.userId, level: b.level, pin: b.pin });
      return reply({ ok: true });
    }
    if (b.action === 'requestOwnerPinReset') {
      // Anyone at the café may ask; the email goes only to the café's owner account.
      return reply(await requestOwnerPinReset({ companyId: b.companyId, actor: user.userId }));
    }
    if (b.action === 'resetOwnerPin') {
      // Only the sign-in made by the emailed link, on the café's owner account.
      const access = await companyAccess(user, b.companyId);
      if (user.deviceId || !user.sessionHash || access?.memberRole !== 'owner')
        return reply({ error: 'Open the link in the reset email to choose a new Owner PIN.' }, 403);
      await changePin({
        companyId: b.companyId,
        actor: user.userId,
        level: 'owner',
        pin: b.pin,
        resetSession: user.sessionHash,
      });
      return reply({ ok: true });
    }
    if (b.action === 'setPins') {
      const access = await companyAccess(user, b.companyId);
      if (user.deviceId || access?.memberRole !== 'owner')
        return reply({ error: 'Sign in with the café email and password to set the PINs.' }, 403);
      if (!recentlyVerified(user))
        return reply({ error: 'Enter the café password again to set the PINs.' }, 403);
      await setFirstPins({
        companyId: b.companyId,
        actor: user.userId,
        managerPin: b.managerPin,
        ownerPin: b.ownerPin,
      });
      return reply({ ok: true });
    }
    if (b.action === 'disconnect') {
      if (!(await disconnectDevice({ companyId: b.companyId, id: b.id, actor: user.userId })))
        return reply({ error: 'That device is not signed in.' }, 404);
      return reply(
        { ok: true, signedOut: b.id === user.deviceId },
        200,
        b.id === user.deviceId ? [deviceCookie('')] : [],
      );
    }
    // Setting up a device: the café's owner account, signed in with its password just now.
    const access = await companyAccess(user, b.companyId);
    if (user.deviceId || access?.memberRole !== 'owner')
      return reply({ error: 'Sign in with the café email and password to set up a device.' }, 403);
    if (!recentlyVerified(user))
      return reply({ error: 'Enter the café password again to set up this device.' }, 403);
    const device = await registerDevice({
      session: user,
      companyId: b.companyId,
      kind: b.kind as 'tablet' | 'personal',
      name: b.name,
    });
    // The password sign-in ended in the same write. Its provider token was kept only inside
    // that record, so nothing holds it now; the browser gets only the device's token.
    return reply({ id: device.id }, 200, [deviceCookie(device.token), sessionCookie('', 0)]);
  } catch (error) {
    if (error instanceof DeviceError || error instanceof PinError)
      return reply({ error: error.message }, error.status);
    throw error;
  }
}

function tried(result: TryResult) {
  if (result.status === 'right') return reply({ level: result.level });
  if (result.status === 'no_pins')
    return reply({ error: 'This café has no PINs yet.', status: 'no_pins' }, 409);
  if (result.status === 'wrong')
    return reply(
      { error: 'That PIN is not right.', status: 'wrong', triesLeft: result.triesLeft },
      403,
    );
  return reply(
    {
      error: result.cafe
        ? 'Too many wrong PINs at this café. Try again later.'
        : 'Too many wrong PINs on this device. Try again later.',
      status: 'paused',
      until: result.until,
      cafe: result.cafe,
    },
    429,
  );
}

export const GET = withCompanyRoute('devices', handleGET);
export const POST = withCompanyRoute('devices', handlePOST);
