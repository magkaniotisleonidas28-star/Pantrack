import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { database } from '@/db/raw';
import { cloverConnection } from '@/lib/clover';
import { D1CloverNotTracked, unlinkedClover } from '@/lib/d1-clover-not-tracked';
import { readCloverMenuItems } from '@/lib/clover-menu-items';
import { userFacingMessage } from '@/lib/user-facing-error';
import { z } from 'zod';

/**
 * Clover items and options marked Not tracked, and what paused Clover sales are
 * waiting on (decision 0012, step P2). Owners and managers: the route family
 * checks the role before these handlers run.
 */
async function handleGET(req: Request) {
  try {
    const companyId = new URL(req.url).searchParams.get('companyId')!;
    const row = await cloverConnection(companyId);
    if (!row) return Response.json({ connected: false, marks: [], unlinked: null });
    const db = database(),
      scope = { companyId, environment: row.environment, merchantId: row.merchant_id };
    const [marks, unlinked] = await Promise.all([
      new D1CloverNotTracked(db).list(scope),
      unlinkedClover(db, companyId, row).catch(() => null),
    ]);
    return Response.json({ connected: true, marks, unlinked });
  } catch {
    return Response.json({ error: 'Could not load Clover items.' }, { status: 503 });
  }
}

const cloverId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_:.-]+$/);
const body = z.union([
  z
    .object({
      companyId: z.string().min(1),
      action: z.enum(['mark', 'unmark']),
      kind: z.enum(['item', 'option']),
      externalId: cloverId,
      name: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  // "Mark all others Not tracked": the server reads the Clover menu itself.
  z
    .object({
      companyId: z.string().min(1),
      action: z.enum(['countUnlinkedItems', 'markUnlinkedItems']),
    })
    .strict(),
]);

async function handlePOST(req: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  let input: z.infer<typeof body>;
  try {
    input = body.parse(await req.json());
  } catch {
    return Response.json({ error: 'Choose a Clover item or option.' }, { status: 400 });
  }
  try {
    const db = database(),
      row = await cloverConnection(input.companyId);
    if (!row) return Response.json({ error: 'Connect Clover first.' }, { status: 400 });
    const scope = {
      companyId: input.companyId,
      environment: row.environment,
      merchantId: row.merchant_id,
    };
    // Only the bulk actions come without a single item or option.
    if (!('kind' in input)) return await allUnlinkedItems(db, scope, input.action, user.email);
    if (input.action === 'mark' && input.kind === 'item') {
      const linked = await db
        .prepare(
          'SELECT 1 AS found FROM clover_item_mappings WHERE company_id=? AND environment=? AND merchant_id=? AND item_id=?',
        )
        .bind(scope.companyId, scope.environment, scope.merchantId, input.externalId)
        .first();
      if (linked)
        return Response.json(
          { error: 'This item is linked to a recipe, so its sales already come off stock.' },
          { status: 400 },
        );
    }
    const store = new D1CloverNotTracked(db);
    const changed =
      input.action === 'mark'
        ? await store.mark(scope, {
            kind: input.kind,
            externalId: input.externalId,
            name: input.name ?? null,
            actor: user.email,
          })
        : await store.unmark(scope, {
            kind: input.kind,
            externalId: input.externalId,
            actor: user.email,
          });
    return Response.json({ ok: true, changed });
  } catch {
    return Response.json({ error: 'Could not save. Try again.' }, { status: 503 });
  }
}

/**
 * Counts, or marks Not tracked, every item on the Clover menu that isn't linked
 * to a recipe. Items only: options are never marked in bulk.
 */
async function allUnlinkedItems(
  db: D1Database,
  scope: { companyId: string; environment: string; merchantId: string },
  action: 'countUnlinkedItems' | 'markUnlinkedItems',
  actor: string,
) {
  let menu: { id: string; name: string }[];
  try {
    menu = await readCloverMenuItems(scope.companyId);
  } catch (error) {
    return Response.json(
      { error: userFacingMessage(error, 'Couldn’t read your Clover menu. Nothing was marked.') },
      { status: 400 },
    );
  }
  if (action === 'markUnlinkedItems') {
    const marked = await new D1CloverNotTracked(db).markItems(
      scope,
      menu.map((item) => ({ externalId: item.id, name: item.name })),
      actor,
    );
    return Response.json({ ok: true, marked });
  }
  const ids = async (query: string) =>
    new Set(
      (
        await db
          .prepare(query)
          .bind(scope.companyId, scope.environment, scope.merchantId)
          .all<{ id: string }>()
      ).results.map((row) => row.id),
    );
  const [linkedIds, markedIds] = await Promise.all([
    ids(
      'SELECT item_id AS id FROM clover_item_mappings WHERE company_id=? AND environment=? AND merchant_id=?',
    ),
    ids(
      "SELECT external_id AS id FROM clover_not_tracked WHERE company_id=? AND environment=? AND merchant_id=? AND kind='item'",
    ),
  ]);
  const linked = menu.filter((item) => linkedIds.has(item.id)).length,
    alreadyMarked = menu.filter((item) => !linkedIds.has(item.id) && markedIds.has(item.id)).length;
  return Response.json({ toMark: menu.length - linked - alreadyMarked, linked, alreadyMarked });
}

export const GET = withCompanyRoute('clover-not-tracked', handleGET);
export const POST = withCompanyRoute('clover-not-tracked', handlePOST);
