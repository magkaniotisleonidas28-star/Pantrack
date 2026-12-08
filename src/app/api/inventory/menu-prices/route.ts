import { z } from 'zod';
import { database } from '@/db/raw';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { MenuPriceError, readMenuPrices, setTypedPrice } from '@/lib/d1-menu-prices';

// Costs step C3: selling prices for menu items, for managers and the owner only (permissions
// in withCompanyRoute). Staff are never sent them.
const disabled = () =>
  Response.json(
    { error: 'Menu prices need exact stock.', code: 'preview_disabled' },
    { status: 404 },
  );
const request = z
  .object({
    action: z.literal('set'),
    companyId: z.string().min(1).max(200),
    recipeId: z.string().min(1).max(200),
    cents: z.number().int().min(1).max(100000000).nullable(),
  })
  .strict();

async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled()) return disabled();
  const companyId = new URL(req.url).searchParams.get('companyId')!;
  try {
    return Response.json(
      { prices: await readMenuPrices(database(), companyId) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Could not load prices. Please retry.' }, { status: 503 });
  }
}

async function handlePOST(req: Request) {
  if (!exactInventoryPreviewEnabled()) return disabled();
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    const body = request.parse(await req.json());
    return Response.json(await setTypedPrice(database(), { ...body, actor: user.email }));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json({ error: 'Enter a price above $0.' }, { status: 400 });
    if (error instanceof MenuPriceError)
      return Response.json({ error: error.message }, { status: 404 });
    return Response.json({ error: 'Could not save. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('menu-prices', handleGET);
export const POST = withCompanyRoute('menu-prices', handlePOST);
