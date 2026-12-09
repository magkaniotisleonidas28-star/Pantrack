import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { exactInventoryPreviewEnabled } from '@/lib/exact-inventory-gate';
import { readExpiryReminders } from '@/lib/d1-expiry-reminders';
import { reminderDay } from '@/lib/expiry-reminders';

// R3d (decision 0016): "Use first / Throw out" for every level, Staff on the tablet included
// (permissions in withCompanyRoute). For the device's day; no prices or costs. Reads records only.
async function handleGET(req: Request) {
  if (!exactInventoryPreviewEnabled())
    return Response.json(
      { error: 'Expiry reminders need exact stock.', code: 'preview_disabled' },
      { status: 404 },
    );
  const url = new URL(req.url);
  const companyId = url.searchParams.get('companyId')!;
  const now = new Date();
  try {
    const reminders = await readExpiryReminders(
      database(),
      companyId,
      reminderDay(url.searchParams.get('today'), now),
    );
    // The server's clock, so waste recorded from a reminder is never dated in the future.
    return Response.json(
      { reminders, serverNow: now.toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Could not load the dates. Please retry.' }, { status: 503 });
  }
}

export const GET = withCompanyRoute('expiry-reminders', handleGET);
