import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { readStockAlerts } from '@/lib/d1-stock-alerts';

// R2b (decision 0015): the café's stock alerts, for managers and the owner only (permissions in
// withCompanyRoute). Reads records; changes nothing.
async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled())
    return Response.json(
      { error: 'Alerts need exact stock.', code: 'preview_disabled' },
      { status: 404 },
    );
  const companyId = new URL(req.url).searchParams.get('companyId')!;
  try {
    return Response.json(await readStockAlerts(database(), companyId), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ error: 'Could not load alerts. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('stock-alerts', handleGET);
