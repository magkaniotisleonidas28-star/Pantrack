import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { readWasteTotals } from '@/lib/d1-waste-totals';

// Costs step C2: the last 7 days' waste per product, which the screens price for managers and
// the owner (permissions in withCompanyRoute). Amounts only; prices stay on the products.
async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled())
    return Response.json(
      { error: 'Waste totals need exact stock.', code: 'preview_disabled' },
      { status: 404 },
    );
  const companyId = new URL(req.url).searchParams.get('companyId')!;
  try {
    return Response.json(await readWasteTotals(database(), companyId), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ error: 'Could not load waste. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('waste-totals', handleGET);
