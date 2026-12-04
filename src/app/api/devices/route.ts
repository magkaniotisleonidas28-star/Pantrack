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

// Café devices (decision 0013, step S2a). The owner sets up and disconnects devices; any
// device can sign itself out. Setting one up needs a password sign-in from the last few
// minutes, on the café's owner account.
const companyId = z.string().min(1).max(200);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('register'),
    companyId,
    kind: z.enum(DEVICE_KINDS as [string, ...string[]]),
    name: z.string().trim().min(1).max(60),
  }),
  z.object({ action: z.literal('disconnect'), companyId, id: z.string().uuid() }),
  z.object({ action: z.literal('leave'), companyId }),
]);

const reply = (body: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
};

async function handleGET(req: Request) {
  const user = (await getChatGPTUser())!;
  const id = new URL(req.url).searchParams.get('companyId')!;
  return reply({ devices: await listDevices(id, user.deviceId) });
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
    if (error instanceof DeviceError) return reply({ error: error.message }, error.status);
    throw error;
  }
}

export const GET = withCompanyRoute('devices', handleGET);
export const POST = withCompanyRoute('devices', handlePOST);
