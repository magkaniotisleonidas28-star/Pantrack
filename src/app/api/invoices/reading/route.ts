import { env } from 'cloudflare:workers';
import { database } from '@/db/raw';
import { withCompanyRoute } from '@/lib/authorization';
import { getChatGPTUser } from '@/lib/chatgpt-auth';
import { D1InvoiceReading } from '@/lib/d1-invoice-reading';

// R4e (decision 0017, 5): what reading invoices cost this month, against the $10 cap. Owner only
// (the `invoice-reading` family needs `integrations`). Reading is on whenever a reader is set up;
// there's no switch (the owner's choice, 2026-12-10). Answers "off" like the invoices route
// while invoices aren't set up on this site.

type Bindings = {
  PANTRACK_INVOICES?: string;
  INVOICE_FILES?: R2Bucket;
  PANTRACK_INVOICE_READER?: string;
};
const bindings = () => env as unknown as Bindings;
const ready = () => bindings().PANTRACK_INVOICES === 'enabled' && !!bindings().INVOICE_FILES;
/** A reader is set up on this server (only the offline fake so far). */
const connected = () => bindings().PANTRACK_INVOICE_READER === 'fake';

export const GET = withCompanyRoute('invoice-reading', async (req) => {
  if (!ready())
    return Response.json({ error: 'Invoices are off.', code: 'invoices_off' }, { status: 404 });
  try {
    if (!(await getChatGPTUser()))
      return Response.json({ error: 'Please sign in again.' }, { status: 401 });
    const companyId = new URL(req.url).searchParams.get('companyId')!;
    return Response.json(await new D1InvoiceReading(database()).usage(companyId, connected()));
  } catch {
    return Response.json({ error: 'Couldn’t load reading costs. Try again.' }, { status: 503 });
  }
});
