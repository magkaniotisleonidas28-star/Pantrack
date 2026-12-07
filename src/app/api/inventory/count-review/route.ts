import { z } from 'zod';
import { database } from '@/db/raw';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { InventoryManagementError } from '@/lib/d1-inventory-management';
import { keepCount, openCountFlags, undoCount } from '@/lib/d1-count-review';

// Step S5b (decision 0013): managers and the owner see flagged Staff counts on Home, keep them
// ("Looks right") or undo them, and undo any product's latest count. Never Staff
// (permissions in withCompanyRoute).
const identity = z.string().trim().min(1).max(200);
const request = z.discriminatedUnion('action', [
  z.object({ action: z.literal('keep'), companyId: identity, countId: identity }).strict(),
  z
    .object({
      action: z.literal('undo'),
      companyId: identity,
      countId: identity,
      operationId: z.string().uuid(),
    })
    .strict(),
]);
const STATUS: Record<string, number> = {
  not_found: 404,
  already_undone: 409,
  not_latest: 409,
  concurrent_update: 409,
  operation_conflict: 409,
  invalid_time: 409,
  cannot_undo: 400,
};
const disabled = () =>
  Response.json(
    { error: 'Count review is not enabled in this workspace.', code: 'preview_disabled' },
    { status: 404 },
  );

async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled()) return disabled();
  const companyId = new URL(req.url).searchParams.get('companyId')!;
  try {
    return Response.json(
      { flags: await openCountFlags(database(), companyId) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Could not load counts. Please retry.' }, { status: 503 });
  }
}

async function handlePOST(req: Request) {
  if (!exactInventoryPreviewEnabled()) return disabled();
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    const body = request.parse(await req.json());
    const db = database();
    if (body.action === 'keep')
      return Response.json(await keepCount(db, { ...body, actor: user.email }));
    return Response.json(await undoCount(db, { ...body, actor: user.email }));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json({ error: 'Check the count details.' }, { status: 400 });
    if (error instanceof InventoryManagementError)
      return Response.json(
        { error: error.message, code: error.code },
        { status: STATUS[error.code] ?? 400 },
      );
    return Response.json({ error: 'Could not save. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('count-review', handleGET);
export const POST = withCompanyRoute('count-review', handlePOST);
