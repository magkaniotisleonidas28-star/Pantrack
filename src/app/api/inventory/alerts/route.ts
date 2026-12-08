import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { readStockAlerts } from '@/lib/d1-stock-alerts';
import { reminderDay } from '@/lib/expiry-reminders';

// R2b (decision 0015): the café's stock alerts, for managers and the owner only (permissions in
// withCompanyRoute), with expiry reminders (R3c) for the device's day. Reads records; changes nothing.
async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled())
    return Response.json(
      { error: 'Alerts need exact stock.', code: 'preview_disabled' },
      { status: 404 },
    );
  const url = new URL(req.url);
  const companyId = url.searchParams.get('companyId')!;
  const now = new Date();
  const today = reminderDay(url.searchParams.get('today'), now);
  try {
    const view = await readStockAlerts(database(), companyId, { today });
    // The server's clock, so waste recorded from a reminder is never dated in the future.
    return Response.json(
      { ...view, serverNow: now.toISOString() },
      {
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch {
    return Response.json({ error: 'Could not load alerts. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('stock-alerts', handleGET);
