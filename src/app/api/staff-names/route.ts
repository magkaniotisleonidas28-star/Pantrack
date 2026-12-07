import { z } from 'zod';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { companyAccess } from '@/lib/company-access';
import {
  StaffNameError,
  STAFF_NAME_MAX,
  addStaffName,
  recentEntryNames,
  removeStaffName,
  setStaffNamesEnabled,
  staffNames,
} from '@/lib/staff-names';

// Staff names (decision 0013, step S4b). Anyone at the café reads the list (the tablet shows
// it); managers and the owner add and remove names; the owner switches names on or off.
// Who made recent entries is for managers and the owner.
const companyId = z.string().min(1).max(200);
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), companyId, name: z.string().max(STAFF_NAME_MAX * 2) }),
  z.object({ action: z.literal('remove'), companyId, id: z.string().uuid() }),
  z.object({ action: z.literal('setEnabled'), companyId, enabled: z.boolean() }),
]);
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function handleGET(req: Request) {
  const user = (await getChatGPTUser())!;
  const id = new URL(req.url).searchParams.get('companyId')!;
  const access = await companyAccess(user, id);
  const list = await staffNames(id);
  return reply({
    ...list,
    ...(access && access.role !== 'employee' ? { entries: await recentEntryNames(id) } : {}),
  });
}

async function handlePOST(req: Request) {
  const user = (await getChatGPTUser())!;
  const b = input.parse(await req.json());
  try {
    if (b.action === 'add')
      return reply(
        await addStaffName({ companyId: b.companyId, name: b.name, actor: user.userId }),
      );
    if (b.action === 'remove') {
      await removeStaffName({ companyId: b.companyId, id: b.id, actor: user.userId });
      return reply({ ok: true });
    }
    await setStaffNamesEnabled({ companyId: b.companyId, enabled: b.enabled, actor: user.userId });
    return reply({ ok: true });
  } catch (error) {
    if (error instanceof StaffNameError) return reply({ error: error.message }, error.status);
    throw error;
  }
}

export const GET = withCompanyRoute('staff-names', handleGET);
export const POST = withCompanyRoute('staff-names', handlePOST);
